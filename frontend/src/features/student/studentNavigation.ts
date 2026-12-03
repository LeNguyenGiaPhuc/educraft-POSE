type ReviewScope = { subjectId?: string; history: boolean; returnSubject?: string; progressParams?: URLSearchParams }
const progressKeys = ['tab', 'type', 'lesson', 'activity', 'range', 'start', 'end', 'page']

function reviewQuery(scope: ReviewScope) {
  const params = new URLSearchParams()
  if (scope.subjectId) params.set('subject', scope.subjectId)
  if (scope.history) params.set('class', 'history')
  if (scope.returnSubject !== undefined || scope.progressParams) {
    params.set('from', 'progress')
    params.set('returnSubject', scope.returnSubject ?? scope.progressParams?.get('subject') ?? scope.subjectId ?? 'all')
    params.set('returnClass', scope.history ? 'history' : 'current')
  }
  for (const key of progressKeys) {
    const value = scope.progressParams?.get(key)
    if (value) params.set(`return_${key}`, value)
  }
  return params
}

export function studentPracticeHistoryPath(scope: ReviewScope & { sessionId?: string }) {
  const params = reviewQuery(scope)
  params.set('view', 'history')
  if (scope.sessionId) params.set('session', scope.sessionId)
  return `/student/practice?${params}`
}

export function studentAssignedResultPath(scope: ReviewScope & { submissionId?: string }) {
  const params = reviewQuery(scope)
  params.set('view', 'results')
  if (scope.submissionId) params.set('result', `exercise:${scope.submissionId}`)
  return `/student/activities?${params}`
}

export function studentNotebookResultPath(scope: ReviewScope & { submissionId: string }) {
  const params = reviewQuery(scope)
  params.set('view', 'results')
  params.set('result', `notebook:${scope.submissionId}`)
  return `/student/activities?${params}`
}

export function studentProgressPath(params: URLSearchParams) {
  const next = new URLSearchParams()
  const history = params.get('returnClass') ?? (params.get('class') === 'history' ? 'history' : 'current')
  const subject = params.get('returnSubject') ?? params.get('subject')
  if (history === 'history') next.set('class', 'history')
  if (subject && subject !== 'all') next.set('subject', subject)
  for (const key of progressKeys) {
    const value = params.get(`return_${key}`)
    if (value) next.set(key, value)
  }
  return `/student/profile${next.size ? `?${next}` : ''}`
}
