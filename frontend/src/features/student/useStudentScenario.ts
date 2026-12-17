import { useSearchParams } from 'react-router'
import type { StudentWorkspace } from '../../lib/api/student'

export type StudentScenario = 'current' | 'unassigned' | 'history-only'

export function withStudentScenario(params: URLSearchParams, next: StudentScenario) {
  const updated = new URLSearchParams(params)
  updated.delete('scenario')
  updated.delete('subject')
  updated.delete('activity')
  updated.delete('result')
  if (next === 'history-only') updated.set('class', 'history')
  else updated.delete('class')
  return updated
}

export function useStudentScenario(data: StudentWorkspace | null) {
  const [params, setParams] = useSearchParams()
  const hasHistory = Boolean(data?.history.length)
  const requested = params.get('class') === 'history' || params.get('scenario') === 'history-only' ? 'history-only' : 'current'
  const scenario: StudentScenario = data?.current ? requested : hasHistory && requested === 'history-only' ? 'history-only' : 'unassigned'

  function setScenario(next: StudentScenario) {
    setParams(withStudentScenario(params, next))
  }

  return { scenario, setScenario }
}
