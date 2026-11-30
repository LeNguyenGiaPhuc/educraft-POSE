import { beforeEach, describe, expect, it, vi } from 'vitest';

const transaction = vi.hoisted(() => vi.fn());
const enqueueJob = vi.hoisted(() => vi.fn());

vi.mock('../../../../../backend/src/lib/prisma.js', () => ({
  prisma: { $transaction: transaction },
}));
vi.mock('../../../../../backend/src/modules/automation/automation-job.repository.js', () => ({
  enqueueJob,
}));

import { AutomationHandlerError } from '../../../../../backend/src/modules/automation/automation-handler.ts';
import {
  clearReconciliationStepsForTests,
  enqueueDeploymentReconciliation,
  registerReconciliationStep,
  runReconciliationBatch,
} from '../../../../../backend/src/modules/automation/automation-reconciliation.ts';

describe('deployment reconciliation', () => {
  beforeEach(() => {
    clearReconciliationStepsForTests();
    transaction.mockReset();
    enqueueJob.mockReset().mockResolvedValue({ id: 'job-1' });
  });

  it('dispatches a bounded batch to the registered step and returns its cursor', async () => {
    const tx = { automationJob: {} };
    const step = vi.fn().mockResolvedValue({ nextCursor: 'row-20', processed: 20 });
    transaction.mockImplementation(async (callback) => callback(tx));
    registerReconciliationStep('materials', step);

    await expect(
      runReconciliationBatch({ schemaVersion: 1, step: 'materials', cursor: 'row-0', batchSize: 20 })
    ).resolves.toEqual({ nextCursor: 'row-20', processed: 20 });

    expect(step).toHaveBeenCalledWith({ cursor: 'row-0', batchSize: 20, tx });
    expect(enqueueJob).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        type: 'DEPLOYMENT_RECONCILIATION',
        payload: {
          schemaVersion: 1,
          step: 'materials',
          cursor: 'row-20',
          batchSize: 20,
        },
      })
    );
  });

  it('does not enqueue a continuation after the final batch', async () => {
    transaction.mockImplementation(async (callback) => callback({ automationJob: {} }));
    registerReconciliationStep('materials', vi.fn().mockResolvedValue({ nextCursor: null, processed: 3 }));

    await runReconciliationBatch({ schemaVersion: 1, step: 'materials', cursor: null, batchSize: 50 });

    expect(enqueueJob).not.toHaveBeenCalled();
  });

  it('fails permanently for an unknown reconciliation step', async () => {
    await expect(
      runReconciliationBatch({ schemaVersion: 1, step: 'missing', cursor: null, batchSize: 50 })
    ).rejects.toEqual(expect.objectContaining<Partial<AutomationHandlerError>>({
      code: 'UNKNOWN_RECONCILIATION_STEP',
      retryable: false,
    }));
    expect(transaction).not.toHaveBeenCalled();
  });

  it('enqueues one idempotent start job per registered step and none for an empty registry', async () => {
    transaction.mockImplementation(async (callback) => callback({ automationJob: {} }));

    await enqueueDeploymentReconciliation();
    expect(transaction).not.toHaveBeenCalled();

    registerReconciliationStep('materials', vi.fn());
    registerReconciliationStep('deadlines', vi.fn());
    await enqueueDeploymentReconciliation();

    expect(enqueueJob).toHaveBeenCalledTimes(2);
    expect(enqueueJob.mock.calls.map((call) => call[1].dedupeKey)).toEqual([
      'deployment-reconciliation:v1:deadlines:start',
      'deployment-reconciliation:v1:materials:start',
    ]);
  });

  it('uses a stable bounded dedupe key for identical continuation cursors', async () => {
    const tx = { automationJob: {} };
    const longCursor = 'cursor-'.repeat(100);
    transaction.mockImplementation(async (callback) => callback(tx));
    registerReconciliationStep(
      'materials',
      vi.fn().mockResolvedValue({ nextCursor: longCursor, processed: 50 })
    );

    const payload = { schemaVersion: 1 as const, step: 'materials', cursor: null, batchSize: 50 };
    await runReconciliationBatch(payload);
    await runReconciliationBatch(payload);

    const keys = enqueueJob.mock.calls.map((call) => call[1].dedupeKey as string);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[0]?.length).toBeLessThanOrEqual(250);
  });
});
