import { beforeEach, describe, expect, it, vi } from 'vitest';

const enqueueJob = vi.hoisted(() => vi.fn());

vi.mock('../../../../../backend/src/modules/automation/automation-job.repository.js', () => ({
  enqueueJob,
}));

import { enqueueDeadlineCloseJob } from '../../../../../backend/src/modules/automation/deadline-jobs.ts';

describe('deadline job scheduling', () => {
  const tx = {} as never;
  const now = new Date('2026-11-29T12:00:00.000Z');

  beforeEach(() => {
    enqueueJob.mockReset().mockResolvedValue({ id: 'job-1' });
  });

  it('schedules close at the deadline and reminder exactly 24 hours earlier', async () => {
    const deadline = new Date('2026-12-02T12:00:00.000Z');

    await enqueueDeadlineCloseJob(tx, {
      kind: 'ACTIVITY',
      resourceId: 'activity-1',
      deadline,
      deadlineVersion: 3,
      now,
    });

    expect(enqueueJob).toHaveBeenNthCalledWith(1, tx, expect.objectContaining({
      type: 'ACTIVITY_AUTO_CLOSE',
      dedupeKey: 'activity-close:activity-1:3',
      availableAt: deadline,
    }));
    expect(enqueueJob).toHaveBeenNthCalledWith(2, tx, expect.objectContaining({
      type: 'DEADLINE_REMINDER',
      dedupeKey: 'deadline-reminder:EXERCISE:activity-1:3',
      availableAt: new Date('2026-12-01T12:00:00.000Z'),
    }));
  });

  it('schedules a reminder immediately when the deadline is less than 24 hours away', async () => {
    await enqueueDeadlineCloseJob(tx, {
      kind: 'NOTEBOOK_PERIOD',
      resourceId: 'period-1',
      deadline: new Date('2026-11-29T14:00:00.000Z'),
      deadlineVersion: 2,
      now,
    });

    expect(enqueueJob).toHaveBeenNthCalledWith(2, tx, expect.objectContaining({
      dedupeKey: 'deadline-reminder:NOTEBOOK_PERIOD:period-1:2',
      availableAt: now,
    }));
  });

  it('does not create a retroactive reminder for an elapsed deadline', async () => {
    await enqueueDeadlineCloseJob(tx, {
      kind: 'ACTIVITY',
      resourceId: 'activity-1',
      deadline: new Date('2026-11-29T11:59:59.000Z'),
      deadlineVersion: 4,
      now,
    });

    expect(enqueueJob).toHaveBeenCalledTimes(1);
    expect(enqueueJob).toHaveBeenCalledWith(tx, expect.objectContaining({
      dedupeKey: 'activity-close:activity-1:4',
    }));
  });
});
