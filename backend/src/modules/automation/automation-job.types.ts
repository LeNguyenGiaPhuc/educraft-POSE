import type { AutomationJob, AutomationJobType, Prisma } from '@prisma/client';

export interface EnqueueAutomationJobInput {
  type: AutomationJobType;
  dedupeKey: string;
  payload: Prisma.InputJsonValue;
  availableAt?: Date;
  priority?: number;
  maxAttempts?: number;
}

export type ClaimedAutomationJob = AutomationJob;

export interface AutomationFailure {
  code: string;
  retryable: boolean;
  /** Used only to make retry scheduling deterministic in tests. */
  randomValue?: number;
}

export class AutomationLeaseLostError extends Error {
  constructor(jobId: string) {
    super(`Automation job ${jobId} is no longer owned by this worker`);
    this.name = 'AutomationLeaseLostError';
  }
}
