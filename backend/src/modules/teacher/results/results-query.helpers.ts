import type { Prisma } from '@prisma/client';

export function toNumber(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }

  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function createActivityFilter(
  classroomSubjectId: string,
  activityId: string | undefined,
  kind: 'EXERCISE' | 'NOTEBOOK_CHECK',
  includeOnlyPublishedActivities = false
): Prisma.ActivityWhereInput {
  const filter: Prisma.ActivityWhereInput = {
    classroom_subject_id: classroomSubjectId,
    kind,
  };

  if (activityId) {
    filter.id = activityId;
  }

  if (includeOnlyPublishedActivities) {
    filter.status = { in: ['PUBLISHED', 'CLOSED'] };
  }

  return filter;
}
