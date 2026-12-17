import { describe, expect, it } from 'vitest';
import { isCurrentPracticeRequest, practicePollingDelay, shouldRefreshPracticeOnVisibilityChange, withPracticeSessionParam } from '../../../../../../frontend/src/features/student/practice/practiceGradingState';

describe('practice grading state', () => {
  it('keeps polling after a transient load error even before a session snapshot exists', () => {
    expect(practicePollingDelay(null, true, true)).toBe(2000);
    expect(practicePollingDelay(null, true, false)).toBeNull();
  });

  it('ignores responses that belong to a previous session selection', () => {
    expect(isCurrentPracticeRequest('session-2', 'session-2')).toBe(true);
    expect(isCurrentPracticeRequest('session-1', 'session-2')).toBe(false);
  });

  it('polls only visible pending and processing sessions', () => {
    expect(practicePollingDelay('PENDING', true)).toBe(2000);
    expect(practicePollingDelay('PROCESSING', true)).toBe(2000);
    expect(practicePollingDelay('GRADED', true)).toBeNull();
    expect(practicePollingDelay('FAILED', true)).toBeNull();
    expect(practicePollingDelay('PENDING', false)).toBeNull();
  });

  it('refreshes only on hidden to visible while waiting', () => {
    expect(shouldRefreshPracticeOnVisibilityChange('PENDING', false, true)).toBe(true);
    expect(shouldRefreshPracticeOnVisibilityChange('PROCESSING', false, true)).toBe(true);
    expect(shouldRefreshPracticeOnVisibilityChange('GRADED', false, true)).toBe(false);
    expect(shouldRefreshPracticeOnVisibilityChange('PENDING', true, false)).toBe(false);
  });

  it('preserves unrelated search parameters while changing session', () => {
    const current = new URLSearchParams('subject=s1&lesson=l1&scenario=current');
    expect(withPracticeSessionParam(current, 'session-1').toString()).toBe('subject=s1&lesson=l1&scenario=current&session=session-1');
    expect(withPracticeSessionParam(current, null).toString()).toBe('subject=s1&lesson=l1&scenario=current');
  });
});
