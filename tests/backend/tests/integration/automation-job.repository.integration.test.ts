import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../../../backend/src/lib/prisma.js';
import {
  claimReadyJobs,
  completeJob,
  enqueueJob,
} from '../../../../backend/src/modules/automation/automation-job.repository.js';

describe('AutomationJob persistence (real PostgreSQL)', () => {
  const dedupePrefix = `automation_job_${randomUUID()}`;

  afterAll(async () => {
    await prisma.automationJob.deleteMany({
      where: { dedupe_key: { startsWith: dedupePrefix } },
    });
    await prisma.$disconnect();
  });

  it('enforces one persisted job per dedupe key', async () => {
    const dedupeKey = `${dedupePrefix}:unique`;
    const data = {
      job_type: 'MATERIAL_PROCESSING' as const,
      dedupe_key: dedupeKey,
      payload: { materialVersionId: randomUUID() },
      available_at: new Date(Date.now() + 60 * 60_000),
    };

    await prisma.automationJob.create({ data });

    await expect(prisma.automationJob.create({ data })).rejects.toMatchObject({
      code: 'P2002',
    } satisfies Partial<Prisma.PrismaClientKnownRequestError>);
  });

  it('concurrently enqueues one idempotent job without a unique-key failure', async () => {
    const dedupeKey = `${dedupePrefix}:idempotent-concurrent`;
    const enqueue = () => prisma.$transaction((tx) => enqueueJob(tx, {
      type: 'DEPLOYMENT_RECONCILIATION',
      dedupeKey,
      payload: { schemaVersion: 1, step: 'test', cursor: null, batchSize: 1 },
    }));

    await expect(Promise.all([enqueue(), enqueue(), enqueue()])).resolves.toEqual([
      undefined, undefined, undefined,
    ]);
    await expect(prisma.automationJob.count({ where: { dedupe_key: dedupeKey } })).resolves.toBe(1);
  });

  it('persists scheduling, lease, retry, and failure metadata', async () => {
    const availableAt = new Date(Date.now() + 60_000);
    const lockedAt = new Date();
    const leaseExpiresAt = new Date(Date.now() + 30_000);
    const workerToken = randomUUID();

    const job = await prisma.automationJob.create({
      data: {
        job_type: 'NOTEBOOK_ANALYSIS',
        dedupe_key: `${dedupePrefix}:lease`,
        payload: { submissionId: randomUUID() },
        status: 'PROCESSING',
        priority: 10,
        attempt_count: 2,
        max_attempts: 5,
        available_at: availableAt,
        locked_at: lockedAt,
        lease_expires_at: leaseExpiresAt,
        worker_token: workerToken,
        last_error_code: 'AI_TIMEOUT',
      },
    });

    expect(job).toMatchObject({
      status: 'PROCESSING',
      priority: 10,
      attempt_count: 2,
      max_attempts: 5,
      worker_token: workerToken,
      last_error_code: 'AI_TIMEOUT',
    });
    expect(job.available_at.getTime()).toBe(availableAt.getTime());
    expect(job.locked_at?.getTime()).toBe(lockedAt.getTime());
    expect(job.lease_expires_at?.getTime()).toBe(leaseExpiresAt.getTime());
  });

  it('uses skip-locked claims so concurrent workers receive different jobs', async () => {
    const now = new Date();
    await prisma.automationJob.createMany({
      data: [
        {
          job_type: 'ACTIVITY_AUTO_CLOSE',
          dedupe_key: `${dedupePrefix}:concurrent:1`,
          payload: { schemaVersion: 1, activityId: randomUUID() },
          available_at: now,
        },
        {
          job_type: 'ACTIVITY_AUTO_CLOSE',
          dedupe_key: `${dedupePrefix}:concurrent:2`,
          payload: { schemaVersion: 1, activityId: randomUUID() },
          available_at: now,
        },
      ],
    });

    const [firstWorker, secondWorker] = await Promise.all([
      claimReadyJobs({ workerToken: randomUUID(), limit: 1, leaseMs: 30_000, now }),
      claimReadyJobs({ workerToken: randomUUID(), limit: 1, leaseMs: 30_000, now }),
    ]);

    expect(firstWorker).toHaveLength(1);
    expect(secondWorker).toHaveLength(1);
    expect(firstWorker[0]?.id).not.toBe(secondWorker[0]?.id);
  });

  it('reclaims an expired processing lease with a new worker token', async () => {
    const now = new Date();
    const oldWorkerToken = randomUUID();
    const newWorkerToken = randomUUID();
    const job = await prisma.automationJob.create({
      data: {
        job_type: 'NOTEBOOK_PERIOD_AUTO_CLOSE',
        dedupe_key: `${dedupePrefix}:expired-lease`,
        payload: { schemaVersion: 1, periodId: randomUUID() },
        status: 'PROCESSING',
        attempt_count: 1,
        locked_at: new Date(now.getTime() - 60_000),
        lease_expires_at: new Date(now.getTime() - 1_000),
        worker_token: oldWorkerToken,
      },
    });

    const claimed = await claimReadyJobs({
      workerToken: newWorkerToken,
      limit: 10,
      leaseMs: 30_000,
      now,
    });
    const reclaimed = claimed.find((candidate) => candidate.id === job.id);

    expect(reclaimed).toMatchObject({
      status: 'PROCESSING',
      attempt_count: 2,
      worker_token: newWorkerToken,
    });
  });

  it('rejects completion by a stale worker token', async () => {
    const now = new Date();
    const currentWorkerToken = randomUUID();
    const staleWorkerToken = randomUUID();
    const job = await prisma.automationJob.create({
      data: {
        job_type: 'DEADLINE_REMINDER',
        dedupe_key: `${dedupePrefix}:stale-completion`,
        payload: { schemaVersion: 1, activityId: randomUUID(), offset: '24h' },
        status: 'PROCESSING',
        attempt_count: 1,
        locked_at: now,
        lease_expires_at: new Date(now.getTime() + 30_000),
        worker_token: currentWorkerToken,
      },
    });

    await expect(completeJob(job.id, staleWorkerToken, now)).resolves.toBe(false);
    await expect(completeJob(job.id, currentWorkerToken, now)).resolves.toBe(true);
  });
});
