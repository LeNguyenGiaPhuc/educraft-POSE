import { createHash } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { AutomationHandlerError } from './automation-handler.js';
import { enqueueJob } from './automation-job.repository.js';

export interface ReconciliationStepInput {
  cursor: string | null;
  batchSize: number;
  tx: Prisma.TransactionClient;
}

export interface ReconciliationBatchResult {
  nextCursor: string | null;
  processed: number;
}

export type ReconciliationStep = (
  input: ReconciliationStepInput
) => Promise<ReconciliationBatchResult>;

export interface ReconciliationPayload {
  schemaVersion: 1;
  step: string;
  cursor: string | null;
  batchSize: number;
}

const steps = new Map<string, ReconciliationStep>();
const DEFAULT_BATCH_SIZE = 50;

export function registerReconciliationStep(name: string, step: ReconciliationStep): void {
  const normalizedName = name.trim();
  if (!normalizedName) {
    throw new Error('Reconciliation step name is required');
  }
  if (steps.has(normalizedName)) {
    throw new Error(`Reconciliation step already registered: ${normalizedName}`);
  }
  steps.set(normalizedName, step);
}

function makeDedupeKey(step: string, cursor: string | null): string {
  if (cursor === null) {
    return `deployment-reconciliation:v1:${step}:start`;
  }
  const cursorHash = createHash('sha256').update(cursor).digest('hex');
  return `deployment-reconciliation:v1:${step}:${cursorHash}`;
}

export async function enqueueDeploymentReconciliation(): Promise<void> {
  const stepNames = [...steps.keys()].sort();
  if (stepNames.length === 0) return;

  await prisma.$transaction(async (tx) => {
    for (const step of stepNames) {
      await enqueueJob(tx, {
        type: 'DEPLOYMENT_RECONCILIATION',
        dedupeKey: makeDedupeKey(step, null),
        payload: {
          schemaVersion: 1,
          step,
          cursor: null,
          batchSize: DEFAULT_BATCH_SIZE,
        },
        priority: -100,
      });
    }
  });
}

export async function runReconciliationBatch(
  payload: ReconciliationPayload
): Promise<ReconciliationBatchResult> {
  const step = steps.get(payload.step);
  if (!step) {
    throw new AutomationHandlerError('UNKNOWN_RECONCILIATION_STEP', false);
  }
  if (!Number.isInteger(payload.batchSize) || payload.batchSize < 1 || payload.batchSize > 500) {
    throw new AutomationHandlerError('INVALID_RECONCILIATION_BATCH_SIZE', false);
  }

  return prisma.$transaction(async (tx) => {
    const result = await step({
      cursor: payload.cursor,
      batchSize: payload.batchSize,
      tx,
    });

    if (result.nextCursor !== null) {
      await enqueueJob(tx, {
        type: 'DEPLOYMENT_RECONCILIATION',
        dedupeKey: makeDedupeKey(payload.step, result.nextCursor),
        payload: {
          ...payload,
          cursor: result.nextCursor,
        },
        priority: -100,
      });
    }

    return result;
  });
}

export function clearReconciliationStepsForTests(): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Reconciliation steps may only be cleared in tests');
  }
  steps.clear();
}
