import type { StudentPracticeSessionStatus } from '../../../lib/api/student'

export function practicePollingDelay(
  status: StudentPracticeSessionStatus | null,
  visible: boolean,
  hasTransientError = false,
): number | null {
  if (!visible) return null
  if (status === 'PENDING' || status === 'PROCESSING') return 2000
  return hasTransientError ? 2000 : null
}

export function isCurrentPracticeRequest(requestedSessionId: string, activeSessionId: string | null): boolean {
  return requestedSessionId === activeSessionId
}

export function shouldRefreshPracticeOnVisibilityChange(
  status: StudentPracticeSessionStatus,
  wasVisible: boolean,
  isVisible: boolean,
): boolean {
  return !wasVisible && isVisible && (status === 'PENDING' || status === 'PROCESSING')
}

export function withPracticeSessionParam(current: URLSearchParams, sessionId: string | null): URLSearchParams {
  const next = new URLSearchParams(current)
  if (sessionId) next.set('session', sessionId)
  else next.delete('session')
  return next
}
