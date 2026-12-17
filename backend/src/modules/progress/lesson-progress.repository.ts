import { Prisma } from '@prisma/client';

export type LessonScoreSource =
  | { exerciseSubmissionId: string; selfPracticeSessionId?: never }
  | { selfPracticeSessionId: string; exerciseSubmissionId?: never };

type ProgressInput = {
  studentId: string;
  classroomSubjectId: string;
  lessonId: string;
  stream: 'ASSIGNED' | 'SELF_PRACTICE';
  earnedPoints: number;
  maxPoints: number;
  occurredAt: Date;
  gradedAt: Date;
  source: LessonScoreSource;
};

export async function recordLessonScoreAndRefreshProgress(
  tx: Prisma.TransactionClient,
  input: ProgressInput
): Promise<void> {
  if (!Number.isFinite(input.maxPoints) || input.maxPoints <= 0) {
    throw new Error('maxPoints must be greater than zero');
  }

  const lockKey = `${input.studentId}:${input.lessonId}:${input.stream}`;
  // pg_advisory_xact_lock returns PostgreSQL void.  Use executeRaw so Prisma
  // does not try to deserialize that void result as a JSON row.
  await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);

  const scoreResult = await tx.lessonScoreResult.create({
    data: {
      student_id: input.studentId,
      classroom_subject_id: input.classroomSubjectId,
      lesson_id: input.lessonId,
      stream: input.stream,
      exercise_submission_id: input.source.exerciseSubmissionId ?? null,
      self_practice_session_id: input.source.selfPracticeSessionId ?? null,
      earned_points: input.earnedPoints,
      max_points: input.maxPoints,
      occurred_at: input.occurredAt,
      graded_at: input.gradedAt,
    },
  });

  const history = await tx.lessonScoreResult.findMany({
    where: { student_id: input.studentId, lesson_id: input.lessonId, stream: input.stream },
    orderBy: [{ occurred_at: 'asc' }, { id: 'asc' }],
  });

  let hasDifficulty = false;
  for (const result of history) {
    const percent = Number(result.earned_points) / Number(result.max_points) * 100;
    if (percent < 50) hasDifficulty = true;
    else if (percent >= 70) hasDifficulty = false;
  }

  const lastResult = history.at(-1) ?? scoreResult;
  await tx.studentLessonProgress.upsert({
    where: {
      student_id_lesson_id_stream: {
        student_id: input.studentId,
        lesson_id: input.lessonId,
        stream: input.stream,
      },
    },
    create: {
      student_id: input.studentId,
      lesson_id: input.lessonId,
      stream: input.stream,
      has_difficulty: hasDifficulty,
      last_result_id: lastResult.id,
    },
    update: { has_difficulty: hasDifficulty, last_result_id: lastResult.id },
  });
}
