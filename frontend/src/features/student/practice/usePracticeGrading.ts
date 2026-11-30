import { useCallback, useEffect, useRef, useState } from 'react'
import { studentApi, type StudentPracticeSessionView } from '../../../lib/api/student'
import { isCurrentPracticeRequest, practicePollingDelay, shouldRefreshPracticeOnVisibilityChange } from './practiceGradingState'

export function usePracticeGrading(sessionId: string | null) {
  const [session, setSession] = useState<StudentPracticeSessionView | null>(null)
  const [loading, setLoading] = useState(Boolean(sessionId))
  const [error, setError] = useState('')
  const [retrying, setRetrying] = useState(false)
  const requestInFlight = useRef<string | null>(null)
  const activeSessionId = useRef(sessionId)
  const [pollVersion, setPollVersion] = useState(0)
  const wasVisible = useRef(typeof document === 'undefined' || document.visibilityState === 'visible')

  const load = useCallback(async (showLoading = false) => {
    const requestedSessionId = sessionId
    if (!requestedSessionId || requestInFlight.current === requestedSessionId) return
    requestInFlight.current = requestedSessionId
    if (showLoading) setLoading(true)
    try {
      const next = await studentApi.practiceSession(requestedSessionId)
      if (isCurrentPracticeRequest(requestedSessionId, activeSessionId.current)) {
        setSession(next)
        setError('')
      }
    } catch (reason) {
      if (isCurrentPracticeRequest(requestedSessionId, activeSessionId.current)) {
        setError(reason instanceof Error ? reason.message : 'Không thể tải kết quả phiên tự ôn.')
      }
    } finally {
      if (requestInFlight.current === requestedSessionId) requestInFlight.current = null
      if (isCurrentPracticeRequest(requestedSessionId, activeSessionId.current)) {
        if (showLoading) setLoading(false)
        setPollVersion((value) => value + 1)
      }
    }
  }, [sessionId])

  useEffect(() => {
    activeSessionId.current = sessionId
    if (!sessionId) {
      setSession(null); setLoading(false); setError(''); return
    }
    setSession(null)
    setError('')
    setLoading(true)
    void load(true)
  }, [load, sessionId])

  useEffect(() => {
    if (!sessionId) return
    const delay = practicePollingDelay(session?.status ?? null, document.visibilityState === 'visible', Boolean(error))
    if (delay === null) return
    const timer = window.setTimeout(() => { void load() }, delay)
    return () => window.clearTimeout(timer)
  }, [error, load, pollVersion, session?.status, sessionId])

  useEffect(() => {
    if (!sessionId) return
    const onVisibilityChange = () => {
      const isVisible = document.visibilityState === 'visible'
      if (session && shouldRefreshPracticeOnVisibilityChange(session.status, wasVisible.current, isVisible)) void load()
      else if (!session && error && !wasVisible.current && isVisible) void load()
      wasVisible.current = isVisible
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [error, load, session, sessionId])

  const retry = useCallback(async () => {
    if (!sessionId) return
    setRetrying(true); setError('')
    try {
      await studentApi.retryPracticeGrading(sessionId)
      await load(true)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không thể chấm lại phiên tự ôn.')
    } finally { setRetrying(false) }
  }, [load, sessionId])

  return { session, loading, error, retrying, retry }
}
