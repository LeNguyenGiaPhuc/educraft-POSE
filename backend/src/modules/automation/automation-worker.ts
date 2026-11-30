import { randomUUID } from 'node:crypto';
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

export async function runAutomationPass(options: {
  now?: Date;
  limit?: number;
  leaseMs?: number;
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

  for (const job of jobs) {
    const workerToken = job.worker_token;
    if (!workerToken) {
      result.leaseLost += 1;
      continue;
    }

    try {
      const handler = getAutomationHandler(job.job_type);
      if (!handler) {
        throw new AutomationHandlerError('AUTOMATION_HANDLER_NOT_REGISTERED', false);
      }

      const parsed = handler.schema.safeParse(job.payload);
      if (!parsed.success) {
        throw new AutomationHandlerError('INVALID_AUTOMATION_PAYLOAD', false);
      }

      await handler.run(parsed.data, {
        jobId: job.id,
        attemptCount: job.attempt_count,
        now,
        leaseMs: options.leaseMs ?? 30_000,
      });

      const transitionNow = options.now ?? new Date();
      if (await completeJob(job.id, workerToken, transitionNow)) {
        result.succeeded += 1;
      } else {
        result.leaseLost += 1;
      }
    } catch (error) {
      const failure = error instanceof AutomationHandlerError
        ? { code: error.code, retryable: error.retryable }
        : { code: 'UNEXPECTED_AUTOMATION_ERROR', retryable: true };

      try {
        const transitionNow = options.now ?? new Date();
        const transition = await retryOrFailJob(job.id, workerToken, failure, transitionNow);
        if (transition === 'PENDING') {
          result.retried += 1;
        } else {
          result.failed += 1;
        }
      } catch (transitionError) {
        if (transitionError instanceof AutomationLeaseLostError) {
          result.leaseLost += 1;
          continue;
        }
        throw transitionError;
      }
    }
  }

  return result;
}
