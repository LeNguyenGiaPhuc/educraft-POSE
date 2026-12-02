import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { env } from '../../config/env.js';
import { AutomationLeaseLostError } from './automation-job.types.js';
import {
  claimReadyJobs,
  completeJob,
  retryOrFailJob,
} from './automation-job.repository.js';
import { AutomationHandlerError } from './automation-handler.js';
import { getAutomationHandler } from './automation-registry.js';

export interface AutomationPassResult {
  claimed: number;
  succeeded: number;
  retried: number;
  failed: number;
  leaseLost: number;
}

export interface AutomationTimingMetric {
  kind: 'perf-job';
  jobId: string;
  jobType: string;
  attempt: number;
  queuedMs: number;
  batchWaitMs: number;
  handlerMs: number;
  transitionMs: number;
  outcome: 'SUCCEEDED' | 'RETRIED' | 'FAILED' | 'LEASE_LOST' | 'TRANSITION_ERROR';
  errorCode?: string;
}

export async function runAutomationPass(options: {
  now?: Date;
  limit?: number;
  leaseMs?: number;
  onMetric?: (metric: AutomationTimingMetric) => void;
} = {}): Promise<AutomationPassResult> {
  const now = options.now ?? new Date();
  const jobs = await claimReadyJobs({
    workerToken: randomUUID(),
    limit: options.limit ?? 10,
    leaseMs: options.leaseMs ?? 30_000,
    now,
  });
  const result: AutomationPassResult = {
    claimed: jobs.length,
    succeeded: 0,
    retried: 0,
    failed: 0,
    leaseLost: 0,
  };
  const claimedAt = performance.now();
  const writeMetric = options.onMetric ?? (env.PERF_DIAGNOSTICS
    ? (metric: AutomationTimingMetric) => console.info(JSON.stringify(metric))
    : undefined);

  for (const job of jobs) {
    const batchWaitMs = Math.max(0, performance.now() - claimedAt);
    const metric: AutomationTimingMetric = {
      kind: 'perf-job',
      jobId: job.id,
      jobType: job.job_type,
      attempt: job.attempt_count,
      queuedMs: Math.max(0, now.getTime() - job.available_at.getTime()) + batchWaitMs,
      batchWaitMs,
      handlerMs: 0,
      transitionMs: 0,
      outcome: 'LEASE_LOST',
    };

    try {
      const workerToken = job.worker_token;
      if (!workerToken) {
        result.leaseLost += 1;
        continue;
      }

      const handler = getAutomationHandler(job.job_type);
      if (!handler) {
        throw new AutomationHandlerError('AUTOMATION_HANDLER_NOT_REGISTERED', false);
      }

      const parsed = handler.schema.safeParse(job.payload);
      if (!parsed.success) {
        throw new AutomationHandlerError('INVALID_AUTOMATION_PAYLOAD', false);
      }

      const handlerStartedAt = performance.now();
      try {
        await handler.run(parsed.data, {
          jobId: job.id,
          attemptCount: job.attempt_count,
          now,
          leaseMs: options.leaseMs ?? 30_000,
        });
      } finally {
        metric.handlerMs = Math.max(0, performance.now() - handlerStartedAt);
      }

      const transitionNow = options.now ?? new Date();
      const transitionStartedAt = performance.now();
      let completed: boolean;
      try {
        completed = await completeJob(job.id, workerToken, transitionNow);
      } finally {
        metric.transitionMs += Math.max(0, performance.now() - transitionStartedAt);
      }
      if (completed) {
        result.succeeded += 1;
        metric.outcome = 'SUCCEEDED';
      } else {
        result.leaseLost += 1;
      }
    } catch (error) {
      const failure = error instanceof AutomationHandlerError
        ? { code: error.code, retryable: error.retryable }
        : { code: 'UNEXPECTED_AUTOMATION_ERROR', retryable: true };
      metric.errorCode = failure.code;

      const transitionStartedAt = performance.now();
      try {
        const workerToken = job.worker_token;
        if (!workerToken) throw new AutomationLeaseLostError(job.id);
        const transitionNow = options.now ?? new Date();
        const transition = await retryOrFailJob(job.id, workerToken, failure, transitionNow);
        if (transition === 'PENDING') {
          result.retried += 1;
          metric.outcome = 'RETRIED';
        } else {
          result.failed += 1;
          metric.outcome = 'FAILED';
        }
      } catch (transitionError) {
        if (transitionError instanceof AutomationLeaseLostError) {
          result.leaseLost += 1;
          continue;
        }
        metric.outcome = 'TRANSITION_ERROR';
        metric.errorCode = 'AUTOMATION_TRANSITION_ERROR';
        throw transitionError;
      } finally {
        metric.transitionMs += Math.max(0, performance.now() - transitionStartedAt);
      }
    } finally {
      if (writeMetric) {
        try {
          writeMetric(metric);
        } catch {
          // Diagnostics must never change job processing.
        }
      }
    }
  }

  return result;
}
