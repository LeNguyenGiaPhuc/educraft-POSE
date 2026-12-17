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
import {
  runAutomationPass,
  type AutomationTimingMetric,
} from '../../../../../backend/src/modules/automation/automation-worker.ts';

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

  it('records one safe metric for a completed attempt', async () => {
    const job = makeJob({
      available_at: new Date(now.getTime() - 5_000),
      created_at: new Date(now.getTime() - 8_000),
    });
    registerMaterialHandler(vi.fn().mockResolvedValue(undefined));
    claimReadyJobs.mockResolvedValue([job]);
    const onMetric = vi.fn<(metric: AutomationTimingMetric) => void>();

    await runAutomationPass({ now, onMetric });

    expect(onMetric).toHaveBeenCalledOnce();
    const metric = onMetric.mock.calls[0][0];
    expect(metric).toMatchObject({
      kind: 'perf-job', jobId: job.id, jobType: 'MATERIAL_PROCESSING',
      attempt: 1, outcome: 'SUCCEEDED',
    });
    expect(metric.queuedMs).toBeGreaterThanOrEqual(5_000);
    expect(metric.batchWaitMs).toBeGreaterThanOrEqual(0);
    expect(metric.handlerMs).toBeGreaterThanOrEqual(0);
    expect(metric.transitionMs).toBeGreaterThanOrEqual(0);
    expect(JSON.stringify(metric)).not.toMatch(/dedupe_key|materialVersionId|schemaVersion/);
  });

  it('records retry and malformed-payload failures as separate attempts', async () => {
    const retryJob = makeJob();
    const malformedJob = makeJob({ payload: { secret: 'private-payload' } });
    registerMaterialHandler(vi.fn().mockRejectedValue(new AutomationHandlerError('TEMPORARY_FAILURE', true)));
    claimReadyJobs.mockResolvedValue([retryJob, malformedJob]);
    retryOrFailJob.mockResolvedValueOnce('PENDING').mockResolvedValueOnce('FAILED');
    const onMetric = vi.fn<(metric: AutomationTimingMetric) => void>();

    const result = await runAutomationPass({ now, onMetric });

    expect(result).toMatchObject({ retried: 1, failed: 1 });
    expect(onMetric.mock.calls.map(([metric]) => [metric.outcome, metric.errorCode])).toEqual([
      ['RETRIED', 'TEMPORARY_FAILURE'],
      ['FAILED', 'INVALID_AUTOMATION_PAYLOAD'],
    ]);
    expect(JSON.stringify(onMetric.mock.calls)).not.toContain('private-payload');
  });

  it('records a lost lease without calling it a success', async () => {
    const job = makeJob();
    registerMaterialHandler(vi.fn().mockResolvedValue(undefined));
    claimReadyJobs.mockResolvedValue([job]);
    completeJob.mockResolvedValue(false);
    const onMetric = vi.fn<(metric: AutomationTimingMetric) => void>();

    const result = await runAutomationPass({ now, onMetric });

    expect(result).toMatchObject({ succeeded: 0, leaseLost: 1 });
    expect(onMetric.mock.calls[0][0].outcome).toBe('LEASE_LOST');
  });

  it('keeps the job result when the diagnostics callback throws', async () => {
    const job = makeJob();
    registerMaterialHandler(vi.fn().mockResolvedValue(undefined));
    claimReadyJobs.mockResolvedValue([job]);

    const result = await runAutomationPass({
      now,
      onMetric: () => { throw new Error('diagnostics unavailable'); },
    });

    expect(result).toMatchObject({ succeeded: 1, failed: 0 });
    expect(completeJob).toHaveBeenCalledOnce();
  });

  it('does not report a database transition error as a lost lease', async () => {
    const job = makeJob();
    registerMaterialHandler(vi.fn().mockRejectedValue(new AutomationHandlerError('TEMPORARY_FAILURE', true)));
    claimReadyJobs.mockResolvedValue([job]);
    retryOrFailJob.mockRejectedValue(new Error('database unavailable'));
    const onMetric = vi.fn<(metric: AutomationTimingMetric) => void>();

    await expect(runAutomationPass({ now, onMetric })).rejects.toThrow('database unavailable');

    expect(onMetric).toHaveBeenCalledOnce();
    expect(onMetric.mock.calls[0][0].outcome).toBe('TRANSITION_ERROR');
  });
});
