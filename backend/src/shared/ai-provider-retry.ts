import { setTimeout as sleep } from 'node:timers/promises';
import { AppError } from './errors/app-error.js';

const RETRYABLE_PROVIDER_CODES = new Set([
  'AI_PROVIDER_RETRYABLE',
  'AI_PROVIDER_TIMEOUT',
  'AI_PROVIDER_INVALID_RESPONSE',
]);

export function normalizeAiMaxRetries(value: number | undefined): number {
  return Math.min(3, Math.max(0, value ?? 0));
}

export function isRetryableAiProviderError(error: unknown): boolean {
  return error instanceof AppError && RETRYABLE_PROVIDER_CODES.has(error.code);
}

export async function waitForAiRetry(attempt: number, baseDelayMs = 250): Promise<void> {
  const delayMs = Math.min(2_000, Math.max(0, baseDelayMs) * (2 ** attempt));
  if (delayMs > 0) await sleep(delayMs);
}
