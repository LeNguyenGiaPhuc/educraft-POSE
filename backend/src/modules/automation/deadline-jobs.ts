import type { Prisma } from '@prisma/client';
import { enqueueJob } from './automation-job.repository.js';

export async function enqueueDeadlineCloseJob(
  tx: Prisma.TransactionClient,
  input: {
    kind: 'ACTIVITY' | 'NOTEBOOK_PERIOD';
    resourceId: string;
    deadline: Date;
    deadlineVersion: number;
    now?: Date;
  }
): Promise<void> {
  await enqueueJob(tx, {
    type: input.kind === 'ACTIVITY' ? 'ACTIVITY_AUTO_CLOSE' : 'NOTEBOOK_PERIOD_AUTO_CLOSE',
    dedupeKey: input.kind === 'ACTIVITY'
      ? `activity-close:${input.resourceId}:${input.deadlineVersion}`
      : `notebook-period-close:${input.resourceId}:${input.deadlineVersion}`,
    payload: {
      schemaVersion: 1,
      resourceId: input.resourceId,
      expectedDeadline: input.deadline.toISOString(),
      deadlineVersion: input.deadlineVersion,
    },
    availableAt: input.deadline,
    priority: 40,
  });

  const now = input.now ?? new Date();
  if (input.deadline.getTime() <= now.getTime()) return;
  const reminderAt = new Date(Math.max(now.getTime(), input.deadline.getTime() - 24 * 60 * 60_000));
  const reminderKind = input.kind === 'ACTIVITY' ? 'EXERCISE' : 'NOTEBOOK_PERIOD';
  await enqueueJob(tx, {
    type: 'DEADLINE_REMINDER',
    dedupeKey: `deadline-reminder:${reminderKind}:${input.resourceId}:${input.deadlineVersion}`,
    payload: {
      schemaVersion: 1,
      resourceKind: reminderKind,
      resourceId: input.resourceId,
      expectedDeadline: input.deadline.toISOString(),
      deadlineVersion: input.deadlineVersion,
    },
    availableAt: reminderAt,
    priority: 30,
  });
}
