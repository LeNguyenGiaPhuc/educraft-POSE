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

export function textFromGeminiResponse(value: unknown): string {
  if (!value || typeof value !== 'object') return '';
  const candidates = (value as { candidates?: unknown[] }).candidates;
  if (!Array.isArray(candidates)) return '';
  const texts: string[] = [];
  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== 'object') continue;
    const content = (candidate as { content?: unknown }).content;
    if (!content || typeof content !== 'object') continue;
    const parts = (content as { parts?: unknown[] }).parts;
    if (!Array.isArray(parts)) continue;
    for (const part of parts) {
      if (!part || typeof part !== 'object') continue;
      const text = (part as { text?: unknown }).text;
      if (typeof text === 'string') texts.push(text);
    }
  }
  return texts.join('').trim();
}

export function parseGeminiObject(text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  } catch {
    // Both malformed JSON and non-object payloads are invalid AI responses.
  }
  throw new AppError('Gemini trả về dữ liệu không hợp lệ.', 502, 'AI_PROVIDER_INVALID_RESPONSE');
}
