import { afterAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { prisma } from '../../../../backend/src/lib/prisma.js';
import { recordLessonScoreAndRefreshProgress } from '../../../../backend/src/modules/progress/lesson-progress.repository.js';

describe('lesson progress persistence (real PostgreSQL)', () => {
  const marker = randomUUID().slice(0, 8);
  const userIds: string[] = [];
  const subjectIds: string[] = [];
  const classroomIds: string[] = [];
  const classroomSubjectIds: string[] = [];
  const lessonIds: string[] = [];
  const sessionIds: string[] = [];

  afterAll(async () => {
    await prisma.studentLessonProgress.deleteMany({ where: { student_id: { in: userIds } } });
    await prisma.lessonScoreResult.deleteMany({ where: { student_id: { in: userIds } } });
    await prisma.selfPracticeSession.deleteMany({ where: { id: { in: sessionIds } } });
    await prisma.lesson.deleteMany({ where: { id: { in: lessonIds } } });
    await prisma.classroomSubject.deleteMany({ where: { id: { in: classroomSubjectIds } } });
    await prisma.classroom.deleteMany({ where: { id: { in: classroomIds } } });
    await prisma.subject.deleteMany({ where: { id: { in: subjectIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  });

  it('records a score through the PostgreSQL advisory lock without void deserialization', async () => {
    const student = await prisma.user.create({
      data: {
        username: `progress_${marker}`,
        password_hash: 'hash',
        full_name: 'Progress Student',
        role: 'STUDENT',
        status: 'ACTIVE',
      },
    });
    userIds.push(student.id);
    const subject = await prisma.subject.create({ data: { name: `Progress Subject ${marker}` } });
    subjectIds.push(subject.id);
    const classroom = await prisma.classroom.create({
      data: { name: `Progress Class ${marker}`, grade_level: 11, academic_year: '2026-2027', status: 'ACTIVE' },
    });
    classroomIds.push(classroom.id);
    const classroomSubject = await prisma.classroomSubject.create({
      data: { classroom_id: classroom.id, subject_id: subject.id },
    });
    classroomSubjectIds.push(classroomSubject.id);
    const lesson = await prisma.lesson.create({
      data: { classroom_subject_id: classroomSubject.id, created_by_id: student.id, title: `Progress Lesson ${marker}`, status: 'PUBLISHED' },
    });
    lessonIds.push(lesson.id);
    const session = await prisma.selfPracticeSession.create({
      data: {
        student_id: student.id,
        classroom_subject_id: classroomSubject.id,
        exercise_type: 'WRITTEN',
        difficulty: 'BASIC',
        question_count: 1,
        started_at: new Date('2026-11-30T10:55:00Z'),
        submitted_at: new Date('2026-11-30T11:00:00Z'),
      },
    });
    sessionIds.push(session.id);

    await expect(prisma.$transaction((tx) => recordLessonScoreAndRefreshProgress(tx, {
      studentId: student.id,
      classroomSubjectId: classroomSubject.id,
      lessonId: lesson.id,
      stream: 'SELF_PRACTICE',
      earnedPoints: 4,
      maxPoints: 5,
      occurredAt: new Date('2026-11-30T11:00:00Z'),
      gradedAt: new Date('2026-11-30T11:01:00Z'),
      source: { selfPracticeSessionId: session.id },
    }))).resolves.toBeUndefined();

    await expect(prisma.studentLessonProgress.findUnique({
      where: { student_id_lesson_id_stream: { student_id: student.id, lesson_id: lesson.id, stream: 'SELF_PRACTICE' } },
    })).resolves.toMatchObject({ has_difficulty: false });
  });
});
