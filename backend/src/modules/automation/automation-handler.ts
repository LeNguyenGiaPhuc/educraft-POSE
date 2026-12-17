import type { ZodType } from 'zod';

export interface AutomationContext {
  jobId: string;
  attemptCount: number;
  now: Date;
  /** Lease used by the queue worker, so domain attempts can share its fence. */
  leaseMs?: number;
}

export interface AutomationHandler<TPayload> {
  schema: ZodType<TPayload>;
  run(payload: TPayload, context: AutomationContext): Promise<void>;
}

export class AutomationHandlerError extends Error {
  public readonly code: string;
  public readonly retryable: boolean;

  constructor(code: string, retryable: boolean, options?: ErrorOptions) {
    super(code, options);
    this.name = 'AutomationHandlerError';
    this.code = code;
    this.retryable = retryable;
  }
}
