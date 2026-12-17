import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AutomationHandlerError } from '../../../../../../backend/src/modules/automation/automation-handler.js';
import { activityAutoCloseHandler } from '../../../../../../backend/src/modules/automation/handlers/activity-auto-close.handler.ts';
import { notebookPeriodAutoCloseHandler } from '../../../../../../backend/src/modules/automation/handlers/notebook-period-auto-close.handler.ts';
import { activityRepository } from '../../../../../../backend/src/modules/teacher/activities/activity.repository.js';
import { notebookCheckRepository } from '../../../../../../backend/src/modules/teacher/notebook-checks/notebook-check.repository.js';

const now = new Date('2026-11-29T12:00:00.000Z');
const context = { jobId: 'job-1', attemptCount: 1, now };

describe('deadline close handlers', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('closes a due published exercise with the expected deadline version', async () => {
    const close = vi.spyOn(activityRepository, 'autoCloseActivity').mockResolvedValue(true);
    const payload = {
      schemaVersion: 1 as const,
      resourceId: 'activity-1',
      expectedDeadline: '2026-11-29T12:00:00.000Z',
      deadlineVersion: 3,
    };

    await activityAutoCloseHandler.run(payload, context);

    expect(close).toHaveBeenCalledWith({
      activityId: 'activity-1',
      expectedDeadline: new Date(payload.expectedDeadline),
      deadlineVersion: 3,
      now,
    });
  });

  it('closes a due notebook period and locks its current submissions atomically', async () => {
    const close = vi.spyOn(notebookCheckRepository, 'autoClosePeriod').mockResolvedValue(true);
    const payload = {
      schemaVersion: 1 as const,
      resourceId: 'period-1',
      expectedDeadline: '2026-11-29T11:59:00.000Z',
      deadlineVersion: 2,
    };

    await notebookPeriodAutoCloseHandler.run(payload, context);

    expect(close).toHaveBeenCalledWith({
      periodId: 'period-1',
      expectedDeadline: new Date(payload.expectedDeadline),
      deadlineVersion: 2,
      now,
    });
  });

  it.each([
    [activityAutoCloseHandler, 'activity-1'],
    [notebookPeriodAutoCloseHandler, 'period-1'],
  ])('does not close before the expected deadline', async (handler, resourceId) => {
    await expect(handler.run({
      schemaVersion: 1,
      resourceId,
      expectedDeadline: '2026-11-29T12:05:00.000Z',
      deadlineVersion: 1,
    }, context)).rejects.toEqual(expect.objectContaining<Partial<AutomationHandlerError>>({
      code: 'DEADLINE_NOT_REACHED',
      retryable: true,
    }));
  });

  it('treats an already closed, archived, deleted, or stale exercise as a successful no-op', async () => {
    const close = vi.spyOn(activityRepository, 'autoCloseActivity').mockResolvedValue(false);

    await expect(activityAutoCloseHandler.run({
      schemaVersion: 1,
      resourceId: 'activity-1',
      expectedDeadline: '2026-11-29T11:00:00.000Z',
      deadlineVersion: 1,
    }, context)).resolves.toBeUndefined();
    expect(close).toHaveBeenCalledOnce();
  });
});
