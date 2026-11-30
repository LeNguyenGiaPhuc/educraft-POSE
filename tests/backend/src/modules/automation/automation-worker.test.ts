import { randomUUID } from 'node:crypto';
import type { AutomationJob } from '@prisma/client';
import { z } from 'zod';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const claimReadyJobs = vi.hoisted(() => vi.fn());
const completeJob = vi.hoisted(() => vi.fn());
const retryOrFailJob = vi.hoisted(() => vi.fn());

vi.mock('../../../../../backend/src/modules/automation/automation-job.repository.js', () => ({
  claimReadyJobs,
  completeJob,
  retryOrFailJob,
}));

import {
  AutomationHandlerError,
  type AutomationHandler,
} from '../../../../../backend/src/modules/automation/automation-handler.ts';
import {
  clearAutomationHandlersForTests,
  registerAutomationHandler,
} from '../../../../../backend/src/modules/automation/automation-registry.ts';
import { runAutomationPass } from '../../../../../backend/src/modules/automation/automation-worker.ts';

const now = new Date('2026-11-29T12:00:00.000Z');

function makeJob(overrides: Partial<AutomationJob> = {}): AutomationJob {
  return {
    id: randomUUID(),
    job_type: 'MATERIAL_PROCESSING',
    dedupe_key: randomUUID(),
    payload: { schemaVersion: 1, materialVersionId: randomUUID() },
    status: 'PROCESSING',
    priority: 0,
    attempt_count: 1,
    max_attempts: 3,
    available_at: now,
    locked_at: now,
    lease_expires_at: new Date(now.getTime() + 30_000),
    worker_token: randomUUID(),
    last_error_code: null,
    created_at: now,
    updated_at: now,
    completed_at: null,
    ...overrides,
  };
}

function registerMaterialHandler(run: AutomationHandler<{ schemaVersion: 1; materialVersionId: string }>['run']) {
  registerAutomationHandler('MATERIAL_PROCESSING', {
    schema: z.object({ schemaVersion: z.literal(1), materialVersionId: z.string().uuid() }),
    run,
  });
}

describe('runAutomationPass', () => {
  beforeEach(() => {
    clearAutomationHandlersForTests();
    claimReadyJobs.mockReset();
    completeJob.mockReset().mockResolvedValue(true);
    retryOrFailJob.mockReset().mockResolvedValue('FAILED');
  });

  it('dispatches a valid job to its typed handler and completes it', async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    const job = makeJob();
    registerMaterialHandler(run);
    claimReadyJobs.mockResolvedValue([job]);

    await expect(runAutomationPass({ now, limit: 5, leaseMs: 30_000 })).resolves.toMatchObject({
      claimed: 1,
      succeeded: 1,
      retried: 0,
      failed: 0,
    });

    expect(run).toHaveBeenCalledWith(job.payload, {
      jobId: job.id,
      attemptCount: job.attempt_count,
      now,
      leaseMs: 30_000,
    });
    expect(completeJob).toHaveBeenCalledWith(job.id, job.worker_token, now);
  });

  it('fails a malformed payload permanently without calling the handler', async () => {
    const run = vi.fn();
    const job = makeJob({ payload: { schemaVersion: 2 } });
    registerMaterialHandler(run);
    claimReadyJobs.mockResolvedValue([job]);

    await runAutomationPass({ now });

    expect(run).not.toHaveBeenCalled();
    expect(retryOrFailJob).toHaveBeenCalledWith(
      job.id,
      job.worker_token,
      { code: 'INVALID_AUTOMATION_PAYLOAD', retryable: false },
      now
    );
  });

  it.each([
    [true, 'PENDING', 'AI_PROVIDER_RETRYABLE'],
    [false, 'FAILED', 'INVALID_DOMAIN_STATE'],
  ] as const)(
    'maps a handler error with retryable=%s to the repository transition',
    async (retryable, transition, code) => {
      const job = makeJob();
      registerMaterialHandler(
        vi.fn().mockRejectedValue(new AutomationHandlerError(code, retryable))
      );
      claimReadyJobs.mockResolvedValue([job]);
      retryOrFailJob.mockResolvedValue(transition);

      const result = await runAutomationPass({ now });

      expect(retryOrFailJob).toHaveBeenCalledWith(
        job.id,
        job.worker_token,
        { code, retryable },
        now
      );
      expect(result).toMatchObject({
        retried: transition === 'PENDING' ? 1 : 0,
        failed: transition === 'FAILED' ? 1 : 0,
      });
    }
  );

  it('continues processing the batch after one job fails', async () => {
    const first = makeJob();
    const second = makeJob();
    const run = vi
      .fn()
      .mockRejectedValueOnce(new AutomationHandlerError('TEMPORARY_FAILURE', true))
      .mockResolvedValueOnce(undefined);
    registerMaterialHandler(run);
    claimReadyJobs.mockResolvedValue([first, second]);
    retryOrFailJob.mockResolvedValue('PENDING');

    await expect(runAutomationPass({ now })).resolves.toMatchObject({
      claimed: 2,
      succeeded: 1,
      retried: 1,
      failed: 0,
    });
    expect(completeJob).toHaveBeenCalledWith(second.id, second.worker_token, now);
  });
});
