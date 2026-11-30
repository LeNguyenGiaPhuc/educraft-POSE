import { describe, expect, it } from 'vitest';
import { selfPracticeWrittenGradingPayloadSchema } from '../../../../../../backend/src/modules/automation/payloads/self-practice-written-grading.payload.js';

describe('self-practice written grading payload', () => {
  it('accepts the version-1 self-practice grading payload', () => {
    const sessionId = '11111111-1111-4111-8111-111111111111';

    expect(selfPracticeWrittenGradingPayloadSchema.parse({ schemaVersion: 1, sessionId })).toEqual({
      schemaVersion: 1,
      sessionId,
    });
  });

  it('rejects an invalid session UUID, schema version, or unknown key', () => {
    expect(() => selfPracticeWrittenGradingPayloadSchema.parse({ schemaVersion: 2, sessionId: 'not-a-uuid' })).toThrow();
    expect(() => selfPracticeWrittenGradingPayloadSchema.parse({ schemaVersion: 1, sessionId: '11111111-1111-4111-8111-111111111111', extra: true })).toThrow();
  });
});
