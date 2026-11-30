import { prisma } from '../../../lib/prisma.js';
import {
  createExerciseDeadlineEventIfMissing,
  exerciseDeadlineSourceKey,
} from './exercise-deadline-event.repository.js';

export type ExerciseCalendarBackfillReport = {
  scanned: number;
  created: number;
  skipped: number;
  failed: Array<{ activityId: string; message: string }>;
};

export async function backfillExerciseCalendarEvents(input: {
  dryRun: boolean;
  batchSize?: number;
}): Promise<ExerciseCalendarBackfillReport> {
  const batchSize = Math.min(200, Math.max(1, Math.floor(input.batchSize ?? 50)));
  const report: ExerciseCalendarBackfillReport = { scanned: 0, created: 0, skipped: 0, failed: [] };
  let cursor: string | undefined;

  while (true) {
    const activities = await prisma.activity.findMany({
      where: {
        kind: 'EXERCISE',
        status: { in: ['PUBLISHED', 'CLOSED'] },
        published_at: { not: null },
        closes_at: { not: null },
      },
      orderBy: { id: 'asc' },
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: batchSize,
      select: {
        id: true, classroom_subject_id: true, created_by_id: true, title: true,
        description: true, published_at: true, closes_at: true,
        exercise: { select: { exercise_type: true } },
      },
    });
    if (activities.length === 0) break;

    for (const activity of activities) {
      report.scanned += 1;
      cursor = activity.id;
      try {
        const deadline = activity.closes_at;
        const publishedAt = activity.published_at;
        if (!deadline || !publishedAt) {
          report.skipped += 1;
          continue;
        }
        const sourceKey = exerciseDeadlineSourceKey(activity.id);
        const existing = await prisma.scheduleEvent.findUnique({ where: { source_key: sourceKey }, select: { id: true } });
        if (existing) {
          report.skipped += 1;
          continue;
        }
        if (input.dryRun) {
          report.created += 1;
          continue;
        }
        const result = await prisma.$transaction((tx) => createExerciseDeadlineEventIfMissing(tx, {
          activityId: activity.id,
          classroomSubjectId: activity.classroom_subject_id,
          createdById: activity.created_by_id,
          exerciseType: activity.exercise?.exercise_type ?? 'WRITTEN',
          title: activity.title,
          description: activity.description,
          deadline,
          publishedAt,
        }));
        if (result.created) report.created += 1;
        else report.skipped += 1;
      } catch (error) {
        report.failed.push({ activityId: activity.id, message: error instanceof Error ? error.message : 'Không xác định' });
      }
    }
    if (activities.length < batchSize) break;
  }
  return report;
}
