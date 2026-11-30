import { describe, expect, it } from 'vitest';
import { BadRequestError } from '../../../../../../backend/src/shared/errors/app-error.js';
import { requireFutureActivityDeadline } from '../../../../../../backend/src/modules/teacher/activities/activity-deadline.js';

describe('activity deadline validation', () => {
  const now = new Date('2026-11-30T12:00:00.000Z');
  it.each([undefined, null, 'not-a-date', '2026-11-30T12:00:00.000Z', '2026-11-29T12:00:00.000Z'])('rejects missing or non-future deadline %s', (value) => {
    expect(() => requireFutureActivityDeadline(value as string | null | undefined, now)).toThrow(BadRequestError);
  });
  it('normalizes future strings and dates', () => {
    const future = '2026-12-01T12:00:00.000Z';
    expect(requireFutureActivityDeadline(future, now)).toEqual(new Date(future));
    expect(requireFutureActivityDeadline(new Date(future), now)).toEqual(new Date(future));
  });
});
