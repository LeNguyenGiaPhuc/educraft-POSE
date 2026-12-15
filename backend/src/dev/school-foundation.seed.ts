import { randomUUID } from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';
import { normalizeAcademicYear } from '../shared/academic-year.js';
import { foundationSubjects, foundationUsers, subjectsForGrade, type FoundationUser } from './school-foundation.data.js';

export type FoundationPlan = {
  version: 1;
  academicYear: string;
  subjects: Array<{ id: string; key: string; name: string }>;
  users: Array<FoundationUser & { id: string }>;
  classrooms: Array<{ id: string; name: string; gradeLevel: number }>;
  assignments: Array<{ id: string; classroomId: string; subjectId: string; teacherId: string }>;
  enrollments: Array<{ id: string; studentId: string; classroomId: string }>;
};

const nameKey = (value: string) => value.normalize('NFC').trim().toLocaleLowerCase('vi');

export async function prepareFoundationPlan(db: Prisma.TransactionClient, academicYear: string): Promise<FoundationPlan> {
  const year = normalizeAcademicYear(academicYear);
  if (!year) throw new Error('Invalid academic year');
  const [subjects, classrooms] = await Promise.all([
    db.subject.findMany({ select: { id: true, name: true, is_active: true } }),
    db.classroom.findMany({ select: { name: true, academic_year: true } }),
  ]);
  const plan: FoundationPlan = {
    version: 1, academicYear: year,
    subjects: foundationSubjects.map(subject => {
      const found = subjects.find(row => nameKey(row.name) === nameKey(subject.name));
      if (found && !found.is_active) throw new Error('Required subject is inactive');
      return { id: found?.id ?? randomUUID(), key: subject.key, name: found?.name ?? subject.name };
    }),
    users: foundationUsers.map(user => ({ ...user, id: randomUUID() })),
    classrooms: [], assignments: [], enrollments: [],
  };
  for (let grade = 6; grade <= 12; grade++) {
    let suffix = 1;
    while (classrooms.some(row => nameKey(row.name) === nameKey(`${grade}A${suffix}`) && normalizeAcademicYear(row.academic_year) === year)) suffix++;
    const classroom = { id: randomUUID(), name: `${grade}A${suffix}`, gradeLevel: grade };
    plan.classrooms.push(classroom);
    for (const key of subjectsForGrade(grade)) {
      const subject = plan.subjects.find(row => row.key === key);
      const teacher = plan.users.find(row => row.subjectKey === key);
      if (!subject || !teacher) throw new Error('Incomplete subject/teacher dataset');
      plan.assignments.push({ id: randomUUID(), classroomId: classroom.id, subjectId: subject.id, teacherId: teacher.id });
    }
    for (const student of plan.users.filter(row => row.grade === grade)) {
      plan.enrollments.push({ id: randomUUID(), studentId: student.id, classroomId: classroom.id });
    }
  }
  return plan;
}

export async function inspectFoundationPlan(db: Prisma.TransactionClient, plan: FoundationPlan) {
  const [subjects, users, classrooms, profiles, assignments, enrollments] = await Promise.all([
    db.subject.findMany({ select: { id: true, name: true, is_active: true } }),
    db.user.findMany({
      where: { OR: [{ id: { in: plan.users.map(row => row.id) } }, { username: { in: plan.users.map(row => row.username), mode: 'insensitive' } }] },
      select: { id: true, username: true, role: true, status: true },
    }),
    db.classroom.findMany({ select: { id: true, name: true, academic_year: true, status: true } }),
    db.teacherProfile.findMany({ where: { teacher_id: { in: plan.users.map(row => row.id) } } }),
    db.classroomSubject.findMany({ where: { classroom_id: { in: plan.classrooms.map(row => row.id) } } }),
    db.classroomEnrollment.findMany({ where: { student_id: { in: plan.users.map(row => row.id) } } }),
  ]);
  for (const subject of plan.subjects) {
    const found = subjects.find(row => row.id === subject.id || nameKey(row.name) === nameKey(subject.name));
    if (found && found.id !== subject.id) throw new Error('Subject conflict: rerun dry-run with a new plan');
    if (found && !found.is_active) throw new Error('Required subject is inactive');
  }
  for (const user of plan.users) {
    const collision = users.find(row => nameKey(row.username) === nameKey(user.username));
    if (collision && collision.id !== user.id) throw new Error('Username conflict: existing account is not owned by this seed');
    const owned = users.find(row => row.id === user.id);
    if (owned && owned.role !== user.role) throw new Error('Account role changed; seed will not overwrite it');
  }
  for (const classroom of plan.classrooms) {
    const collision = classrooms.find(row => nameKey(row.name) === nameKey(classroom.name) && normalizeAcademicYear(row.academic_year) === plan.academicYear);
    if (collision && collision.id !== classroom.id) throw new Error('Classroom conflict: rerun dry-run with a new plan');
  }
  for (const assignment of plan.assignments) {
    const collision = assignments.find(row => row.classroom_id === assignment.classroomId && row.subject_id === assignment.subjectId);
    if (collision && collision.id !== assignment.id) throw new Error('Assignment conflict: seed will not overwrite it');
  }
  for (const enrollment of plan.enrollments) {
    if (!enrollments.some(row => row.id === enrollment.id) && enrollments.some(row => row.student_id === enrollment.studentId && row.left_at === null)) {
      throw new Error('Enrollment conflict: student already has a current class');
    }
  }

  const missing = {
    subjects: plan.subjects.filter(row => !subjects.some(existing => existing.id === row.id)),
    users: plan.users.filter(row => !users.some(existing => existing.id === row.id)),
    classrooms: plan.classrooms.filter(row => !classrooms.some(existing => existing.id === row.id)),
    profiles: plan.users.filter(row => row.role === 'TEACHER' && !profiles.some(existing => existing.teacher_id === row.id)),
    assignments: plan.assignments.filter(row => !assignments.some(existing => existing.id === row.id)),
    enrollments: plan.enrollments.filter(row => !enrollments.some(existing => existing.id === row.id)),
  };
  // A rerun must not extend an archived class or use an inactive/mismatched teacher.
  for (const relation of [...missing.assignments, ...missing.enrollments]) {
    if (classrooms.some(row => row.id === relation.classroomId && row.status !== 'ACTIVE')) throw new Error('Target class is no longer active');
  }
  for (const assignment of missing.assignments) {
    const teacher = users.find(row => row.id === assignment.teacherId);
    const profile = profiles.find(row => row.teacher_id === assignment.teacherId);
    if ((teacher && teacher.status !== 'ACTIVE') || (profile && profile.specialized_subject_id !== assignment.subjectId)) throw new Error('Assigned teacher is inactive or specialization changed');
  }
  return { ...missing, counts: {
    subjects: missing.subjects.length, users: missing.users.length, teacherProfiles: missing.profiles.length,
    classrooms: missing.classrooms.length, classroomSubjects: missing.assignments.length, enrollments: missing.enrollments.length,
  } };
}

export async function applyFoundationPlan(db: PrismaClient, plan: FoundationPlan, hashes: ReadonlyMap<string, string>) {
  return db.$transaction(async tx => {
    // Same-dataset runs serialize; the surrounding transaction handles conflicts atomically.
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext('educraft:school-foundation:v1'))`;
    const missing = await inspectFoundationPlan(tx, plan);
    for (const user of missing.users) if (!hashes.get(user.id)) throw new Error('Missing password hash for new account');
    await tx.subject.createMany({ data: missing.subjects.map(row => ({ id: row.id, name: row.name, is_active: true })) });
    await tx.user.createMany({ data: missing.users.map(row => ({
      id: row.id, username: row.username, full_name: row.fullName, contact: row.contact,
      role: row.role, status: 'ACTIVE', must_change_password: true, password_hash: hashes.get(row.id) as string,
    })) });
    await tx.teacherProfile.createMany({ data: missing.profiles.map(row => {
      const subject = plan.subjects.find(item => item.key === row.subjectKey);
      if (!subject) throw new Error('Missing teacher specialization');
      return { teacher_id: row.id, specialized_subject_id: subject.id, qualification: `Giáo viên bộ môn ${subject.name} — hồ sơ trình diễn` };
    }) });
    await tx.classroom.createMany({ data: missing.classrooms.map(row => ({ id: row.id, name: row.name, grade_level: row.gradeLevel, academic_year: plan.academicYear, status: 'ACTIVE' })) });
    await tx.classroomSubject.createMany({ data: missing.assignments.map(row => ({ id: row.id, classroom_id: row.classroomId, subject_id: row.subjectId, teacher_id: row.teacherId })) });
    await tx.classroomEnrollment.createMany({ data: missing.enrollments.map(row => ({ id: row.id, student_id: row.studentId, classroom_id: row.classroomId })) });
    return missing.counts;
  }, { maxWait: 15000, timeout: 60000 });
}
