import { beforeEach, describe, expect, it, vi } from 'vitest';

const transaction = vi.hoisted(() => vi.fn());

vi.mock('../../../../../backend/src/lib/prisma.js', () => ({
  prisma: { $transaction: transaction },
}));

import {
  calculateRetryBackoffMs,
  enqueueJob,
  retryFailedJob,
  retryOrFailJob,
} from '../../../../../backend/src/modules/automation/automation-job.repository.ts';

describe('automation job repository', () => {
  beforeEach(() => {
    transaction.mockReset();
  });

  it('enqueues idempotently with a deterministic dedupe key', async () => {
    const createMany = vi.fn().mockResolvedValue({ count: 0 });
    const tx = {
      automationJob: { createMany },
    };

    await expect(
      enqueueJob(tx as never, {
        type: 'MATERIAL_PROCESSING',
        dedupeKey: 'material:v1:version-1',
        payload: { schemaVersion: 1, materialVersionId: 'version-1' },
        availableAt: new Date('2026-11-29T12:00:00.000Z'),
        priority: 20,
        maxAttempts: 4,
      })
    ).resolves.toBeUndefined();

    expect(createMany).toHaveBeenCalledWith({
      data: {
        job_type: 'MATERIAL_PROCESSING',
        dedupe_key: 'material:v1:version-1',
        payload: { schemaVersion: 1, materialVersionId: 'version-1' },
        available_at: new Date('2026-11-29T12:00:00.000Z'),
        priority: 20,
        max_attempts: 4,
      },
      skipDuplicates: true,
    });
  });

  it('calculates bounded exponential backoff with deterministic jitter', () => {
    expect(calculateRetryBackoffMs(1, 0.5)).toBe(1_000);
    expect(calculateRetryBackoffMs(2, 0.5)).toBe(2_000);
    expect(calculateRetryBackoffMs(20, 0.5)).toBe(15 * 60_000);
    expect(calculateRetryBackoffMs(1, 0)).toBe(800);
    expect(calculateRetryBackoffMs(1, 1)).toBe(1_200);
  });

  it('requeues only a failed job and clears stale execution state', async () => {
    const now = new Date('2026-11-29T12:00:00.000Z');
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const tx = { automationJob: { updateMany } };

    await expect(retryFailedJob(tx as never, 'material-processing:version-1', now)).resolves.toBe(
      true
    );

    expect(updateMany).toHaveBeenCalledWith({
      where: {
        dedupe_key: 'material-processing:version-1',
        status: 'FAILED',
      },
      data: {
        status: 'PENDING',
        attempt_count: 0,
        available_at: now,
        locked_at: null,
        lease_expires_at: null,
        worker_token: null,
        last_error_code: null,
        completed_at: null,
      },
    });
  });

  it('returns a retryable job to pending with a future availability time', async () => {
    const now = new Date('2026-11-29T12:00:00.000Z');
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    transaction.mockImplementation(async (callback) =>
      callback({
        automationJob: {
          findFirst: vi.fn().mockResolvedValue({ attempt_count: 1, max_attempts: 3 }),
          updateMany,
        },
      })
    );

    await expect(
      retryOrFailJob(
        'job-1',
        'e95e6d57-299e-4d17-b577-86c48fc91cbc',
        { code: 'AI_TIMEOUT', retryable: true, randomValue: 0.5 },
        now
      )
    ).resolves.toBe('PENDING');

    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: 'job-1',
        status: 'PROCESSING',
        worker_token: 'e95e6d57-299e-4d17-b577-86c48fc91cbc',
        lease_expires_at: { gt: now },
      },
      data: {
        status: 'PENDING',
        available_at: new Date('2026-11-29T12:00:01.000Z'),
        locked_at: null,
        lease_expires_at: null,
        worker_token: null,
        last_error_code: 'AI_TIMEOUT',
        completed_at: null,
      },
    });
  });

  it.each([
    [{ code: 'INVALID_PAYLOAD', retryable: false, randomValue: 0.5 }, 1, 3],
    [{ code: 'AI_TIMEOUT', retryable: true, randomValue: 0.5 }, 3, 3],
  ])('fails permanently for non-retryable errors or exhausted attempts', async (failure, attemptCount, maxAttempts) => {
    const now = new Date('2026-11-29T12:00:00.000Z');
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    transaction.mockImplementation(async (callback) =>
      callback({
        automationJob: {
          findFirst: vi.fn().mockResolvedValue({ attempt_count: attemptCount, max_attempts: maxAttempts }),
          updateMany,
        },
      })
    );

    await expect(
      retryOrFailJob('job-1', 'e95e6d57-299e-4d17-b577-86c48fc91cbc', failure, now)
    ).resolves.toBe('FAILED');

    expect(updateMany).toHaveBeenCalledWith({
      where: {
        id: 'job-1',
        status: 'PROCESSING',
        worker_token: 'e95e6d57-299e-4d17-b577-86c48fc91cbc',
        lease_expires_at: { gt: now },
      },
      data: {
        status: 'FAILED',
        locked_at: null,
        lease_expires_at: null,
        worker_token: null,
        last_error_code: failure.code,
        completed_at: now,
      },
    });
  });
});
