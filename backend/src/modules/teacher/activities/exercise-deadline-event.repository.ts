import type { Prisma } from '@prisma/client';

export type ExerciseDeadlineEventInput = {
  activityId: string;
  classroomSubjectId: string;
  createdById: string;
  exerciseType: 'QUIZ' | 'WRITTEN';
  title: string;
  description: string;
  deadline: Date;
  publishedAt: Date;
};

export function exerciseDeadlineSourceKey(activityId: string): string {
  return `exercise-deadline:${activityId}`;
}

export async function upsertExerciseDeadlineEvent(
  tx: Prisma.TransactionClient,
  input: ExerciseDeadlineEventInput
): Promise<{ id: string; starts_at: Date }> {
  const details = input.description.trim() || 'Hạn nộp hoạt động';
  return tx.scheduleEvent.upsert({
    where: { source_key: exerciseDeadlineSourceKey(input.activityId) },
    create: {
      source_key: exerciseDeadlineSourceKey(input.activityId),
      activity_id: input.activityId,
      classroom_subject_id: input.classroomSubjectId,
      created_by_id: input.createdById,
      title: input.title,
      details,
      event_type: input.exerciseType,
      starts_at: input.deadline,
      published_at: input.publishedAt,
    },
    update: {
      classroom_subject_id: input.classroomSubjectId,
      created_by_id: input.createdById,
      title: input.title,
      details,
      event_type: input.exerciseType,
      starts_at: input.deadline,
      published_at: input.publishedAt,
    },
    select: { id: true, starts_at: true },
  });
}

/**
 * Backfill-only insertion.  Unlike runtime updates, a deployment repair must
 * never overwrite an event that was created or edited after its source row was
 * read.  The unique source key is the concurrency fence.
 */
export async function createExerciseDeadlineEventIfMissing(
  tx: Prisma.TransactionClient,
  input: ExerciseDeadlineEventInput
): Promise<{ created: boolean; id: string; starts_at: Date }> {
  const details = input.description.trim() || 'Hạn nộp hoạt động';
  const sourceKey = exerciseDeadlineSourceKey(input.activityId);
  try {
    const created = await tx.scheduleEvent.create({
      data: {
        source_key: sourceKey,
        activity_id: input.activityId,
        classroom_subject_id: input.classroomSubjectId,
        created_by_id: input.createdById,
        title: input.title,
        details,
        event_type: input.exerciseType,
        starts_at: input.deadline,
        published_at: input.publishedAt,
      },
      select: { id: true, starts_at: true },
    });
    return { created: true, ...created };
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
    if (code !== 'P2002') throw error;
    const existing = await tx.scheduleEvent.findUnique({
      where: { source_key: sourceKey },
      select: { id: true, starts_at: true },
    });
    if (!existing) throw error;
    return { created: false, ...existing };
  }
}
