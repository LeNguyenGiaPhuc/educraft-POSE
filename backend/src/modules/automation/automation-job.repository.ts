import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import type {
  AutomationFailure,
  ClaimedAutomationJob,
  EnqueueAutomationJobInput,
} from './automation-job.types.js';
import { AutomationLeaseLostError } from './automation-job.types.js';

const BASE_RETRY_DELAY_MS = 1_000;
const MAX_RETRY_DELAY_MS = 15 * 60_000;
const JITTER_RATIO = 0.2;

type AutomationJobTransaction = Pick<Prisma.TransactionClient, 'automationJob'>;

export function calculateRetryBackoffMs(attemptCount: number, randomValue = Math.random()): number {
  const safeAttemptCount = Math.max(1, Math.floor(attemptCount));
  const boundedRandomValue = Math.min(1, Math.max(0, randomValue));
  const exponentialDelay = Math.min(
    MAX_RETRY_DELAY_MS,
    BASE_RETRY_DELAY_MS * 2 ** (safeAttemptCount - 1)
  );
  const jitterMultiplier = 1 - JITTER_RATIO + boundedRandomValue * JITTER_RATIO * 2;

  return Math.min(MAX_RETRY_DELAY_MS, Math.round(exponentialDelay * jitterMultiplier));
}

export async function enqueueJob(
  tx: AutomationJobTransaction,
  input: EnqueueAutomationJobInput
): Promise<void> {
  await tx.automationJob.createMany({
    data: {
      job_type: input.type,
      dedupe_key: input.dedupeKey,
      payload: input.payload,
      ...(input.availableAt ? { available_at: input.availableAt } : {}),
      ...(input.priority !== undefined ? { priority: input.priority } : {}),
      ...(input.maxAttempts !== undefined ? { max_attempts: input.maxAttempts } : {}),
    },
    skipDuplicates: true,
  });
}

export async function retryFailedJob(
  tx: AutomationJobTransaction,
  dedupeKey: string,
  now: Date
): Promise<boolean> {
  const result = await tx.automationJob.updateMany({
    where: {
      dedupe_key: dedupeKey,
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

  return result.count === 1;
}

export async function claimReadyJobs(input: {
  workerToken: string;
  limit: number;
  leaseMs: number;
  now: Date;
}): Promise<ClaimedAutomationJob[]> {
  const limit = Math.min(100, Math.max(1, Math.floor(input.limit)));
  const leaseMs = Math.max(1_000, Math.floor(input.leaseMs));
  const leaseExpiresAt = new Date(input.now.getTime() + leaseMs);

  return prisma.$transaction((tx) =>
    tx.$queryRaw<ClaimedAutomationJob[]>(Prisma.sql`
      WITH claimable AS (
        SELECT "id"
        FROM "automation_jobs"
        WHERE (
          ("status" = 'PENDING' AND "available_at" <= ${input.now})
          OR ("status" = 'PROCESSING' AND "lease_expires_at" <= ${input.now})
        )
          AND "attempt_count" < "max_attempts"
        ORDER BY "priority" DESC, "available_at" ASC, "created_at" ASC
        FOR UPDATE SKIP LOCKED
        LIMIT ${limit}
      )
      UPDATE "automation_jobs" AS job
      SET
        "status" = 'PROCESSING',
        "attempt_count" = job."attempt_count" + 1,
        "locked_at" = ${input.now},
        "lease_expires_at" = ${leaseExpiresAt},
        "worker_token" = ${input.workerToken}::uuid,
        "last_error_code" = NULL,
        "updated_at" = ${input.now}
      FROM claimable
      WHERE job."id" = claimable."id"
      RETURNING job.*
    `)
  );
}

export async function completeJob(id: string, workerToken: string, now: Date): Promise<boolean> {
  const result = await prisma.automationJob.updateMany({
    where: {
      id,
      status: 'PROCESSING',
      worker_token: workerToken,
      lease_expires_at: { gt: now },
    },
    data: {
      status: 'SUCCEEDED',
      locked_at: null,
      lease_expires_at: null,
      worker_token: null,
      last_error_code: null,
      completed_at: now,
    },
  });

  return result.count === 1;
}

export async function retryOrFailJob(
  id: string,
  workerToken: string,
  failure: AutomationFailure,
  now: Date
): Promise<'PENDING' | 'FAILED'> {
  return prisma.$transaction(async (tx) => {
    const job = await tx.automationJob.findFirst({
      where: {
        id,
        status: 'PROCESSING',
        worker_token: workerToken,
        lease_expires_at: { gt: now },
      },
      select: {
        attempt_count: true,
        max_attempts: true,
      },
    });

    if (!job) {
      throw new AutomationLeaseLostError(id);
    }

    const shouldFail = !failure.retryable || job.attempt_count >= job.max_attempts;
    const status = shouldFail ? 'FAILED' : 'PENDING';
    const result = await tx.automationJob.updateMany({
      where: {
        id,
        status: 'PROCESSING',
        worker_token: workerToken,
        lease_expires_at: { gt: now },
      },
      data: shouldFail
        ? {
            status,
            locked_at: null,
            lease_expires_at: null,
            worker_token: null,
            last_error_code: failure.code,
            completed_at: now,
          }
        : {
            status,
            available_at: new Date(
              now.getTime() + calculateRetryBackoffMs(job.attempt_count, failure.randomValue)
            ),
            locked_at: null,
            lease_expires_at: null,
            worker_token: null,
            last_error_code: failure.code,
            completed_at: null,
          },
    });

    if (result.count !== 1) {
      throw new AutomationLeaseLostError(id);
    }

    return status;
  });
}
