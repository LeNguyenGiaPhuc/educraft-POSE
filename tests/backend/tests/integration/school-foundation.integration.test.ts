import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '../../../../backend/src/lib/prisma.js';
import { applyFoundationPlan, inspectFoundationPlan, prepareFoundationPlan, type FoundationPlan } from '../../../../backend/src/dev/school-foundation.seed.js';

describe('school foundation additive seed (real PostgreSQL)', () => {
  let plan: FoundationPlan;
  const marker = randomUUID();
  let legacyClassId: string;
  let legacyStudentId: string;
  let legacyTeacherId: string;
  let original: string;
  const existingSubjectIds: string[] = [];
  const snapshot = async () => JSON.stringify({
    users: await prisma.user.findMany({ where: { id: { in: [legacyStudentId, legacyTeacherId] } }, orderBy: { id: 'asc' } }),
    classrooms: await prisma.classroom.findMany({ where: { id: legacyClassId } }),
    subjects: await prisma.subject.findMany({ where: { id: { in: existingSubjectIds } }, orderBy: { id: 'asc' } }),
    enrollments: await prisma.classroomEnrollment.findMany({ where: { student_id: legacyStudentId } }),
    profiles: await prisma.teacherProfile.findMany({ where: { teacher_id: legacyTeacherId } }),
    assignments: await prisma.classroomSubject.findMany({ where: { classroom_id: legacyClassId } }),
  });

  beforeAll(async () => {
    for (const name of ['Địa Lí', 'Lịch sử', 'Ngữ Văn', 'Sinh học']) {
      existingSubjectIds.push((await prisma.subject.create({ data: { name } })).id);
    }
    legacyTeacherId = (await prisma.user.create({ data: { username: `legacy_teacher_${marker}`, full_name: 'Legacy Teacher', password_hash: 'legacy-test-hash', role: 'TEACHER' } })).id;
    legacyStudentId = (await prisma.user.create({ data: { username: `legacy_student_${marker}`, full_name: 'Legacy Student', password_hash: 'legacy-test-hash', role: 'STUDENT' } })).id;
    legacyClassId = (await prisma.classroom.create({ data: { name: '6A1', grade_level: 6, academic_year: '2026–2027' } })).id;
    await prisma.teacherProfile.create({ data: { teacher_id: legacyTeacherId, specialized_subject_id: existingSubjectIds[1], qualification: 'Legacy qualification' } });
    await prisma.classroomEnrollment.create({ data: { student_id: legacyStudentId, classroom_id: legacyClassId } });
    await prisma.classroomSubject.create({ data: { classroom_id: legacyClassId, subject_id: existingSubjectIds[1], teacher_id: legacyTeacherId } });
    original = await snapshot();
    plan = await prepareFoundationPlan(prisma, '2026-2027');
  });

  afterAll(async () => {
    const users = [...(plan?.users.map(item => item.id) ?? []), legacyStudentId, legacyTeacherId].filter(Boolean);
    const classes = [...(plan?.classrooms.map(item => item.id) ?? []), legacyClassId].filter(Boolean);
    await prisma.classroomEnrollment.deleteMany({ where: { student_id: { in: users } } });
    await prisma.classroomSubject.deleteMany({ where: { classroom_id: { in: classes } } });
    await prisma.teacherProfile.deleteMany({ where: { teacher_id: { in: users } } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await prisma.classroom.deleteMany({ where: { id: { in: classes } } });
    await prisma.subject.deleteMany({ where: { id: { in: [...(plan?.subjects.map(item => item.id) ?? []), ...existingSubjectIds] } } });
    await prisma.$disconnect();
  });

  it('dry-run reuses case-insensitive subjects, avoids old classes and writes nothing', async () => {
    const missing = await inspectFoundationPlan(prisma, plan);
    expect(missing.counts).toEqual({ subjects: 14, users: 158, teacherProfiles: 18, classrooms: 7, classroomSubjects: 74, enrollments: 140 });
    expect(plan.classrooms.find(item => item.gradeLevel === 6)?.name).toBe('6A2');
    expect(await snapshot()).toBe(original);
    expect(await prisma.user.count()).toBe(2);
  });

  it('rejects unowned usernames and inactive required subjects without touching legacy data', async () => {
    const conflict = await prisma.user.create({ data: { username: plan.users[0].username.toUpperCase(), full_name: 'Conflicting Identity', password_hash: 'test-hash', role: 'TEACHER' } });
    await expect(inspectFoundationPlan(prisma, plan)).rejects.toThrow(/conflict/i);
    await prisma.user.delete({ where: { id: conflict.id } });
    await prisma.subject.update({ where: { id: existingSubjectIds[0] }, data: { is_active: false } });
    await expect(inspectFoundationPlan(prisma, plan)).rejects.toThrow(/inactive/i);
    await prisma.subject.update({ where: { id: existingSubjectIds[0] }, data: { is_active: true } });
    original = await snapshot();
  });

  it('rolls back the whole batch if a database constraint fails', async () => {
    const invalid = structuredClone(plan);
    invalid.assignments[0].teacherId = randomUUID();
    const hashes = new Map(plan.users.map(item => [item.id, 'test-only-hash']));
    await expect(applyFoundationPlan(prisma, invalid, hashes)).rejects.toThrow();
    expect(await prisma.user.count()).toBe(2);
    expect(await prisma.subject.count()).toBe(4);
    expect(await snapshot()).toBe(original);
  });

  it('creates the complete valid graph and never resets edited accounts on rerun', async () => {
    const hashes = new Map(plan.users.map(item => [item.id, 'test-only-initial-hash']));
    const created = await applyFoundationPlan(prisma, plan, hashes);
    expect(created.users).toBe(158);
    expect(created.classroomSubjects).toBe(74);
    expect(await snapshot()).toBe(original);
    const student = plan.users.find(item => item.role === 'STUDENT');
    if (!student) throw new Error('Missing student fixture');
    await prisma.user.update({ where: { id: student.id }, data: { status: 'INACTIVE', password_hash: 'changed-test-hash' } });
    const repeated = await applyFoundationPlan(prisma, plan, new Map());
    expect(Object.values(repeated).every(count => count === 0)).toBe(true);
    expect(await prisma.user.findUnique({ where: { id: student.id }, select: { status: true, password_hash: true } })).toEqual({ status: 'INACTIVE', password_hash: 'changed-test-hash' });
    const assignments = await prisma.classroomSubject.findMany({ where: { classroom_id: { in: plan.classrooms.map(item => item.id) } }, include: { teacher: { include: { teacherProfile: true } } } });
    expect(assignments.every(item => item.subject_id === item.teacher?.teacherProfile?.specialized_subject_id)).toBe(true);
    expect(await snapshot()).toBe(original);
  });
});
