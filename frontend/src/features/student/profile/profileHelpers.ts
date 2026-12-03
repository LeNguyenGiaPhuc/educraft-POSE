import type { StudentProfile, StudentResults } from '../../../lib/api/student'
import { vietnamDateKey } from '../../../lib/date/format'

export type ProgressFilters = {
  tab: 'assigned' | 'practice' | 'notebooks'
  type: 'all' | 'QUIZ' | 'WRITTEN'
  lesson: string
  activity: string
  range: 'all' | '7' | '30' | 'custom'
  start: string
  end: string
  page: number
  error: string
}

function validDate(value: string | null): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return ''
  const date = new Date(`${value}T00:00:00Z`)
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return ''
  return value
}

export function readProgressFilters(params: URLSearchParams): ProgressFilters {
  const tab = params.get('tab')
  const type = params.get('type')
  const range = params.get('range')
  const start = validDate(params.get('start'))
  const end = validDate(params.get('end'))
  const page = Number(params.get('page') ?? 1)
  let error = ''
  if (range === 'custom') {
    if (!start || !end) error = 'Chọn đủ từ ngày và đến ngày để xem kết quả.'
    else if (start > end) error = 'Từ ngày phải trước hoặc bằng đến ngày.'
  }
  return {
    tab: tab === 'practice' || tab === 'notebooks' ? tab : 'assigned',
    type: type === 'QUIZ' || type === 'WRITTEN' ? type : 'all',
    lesson: params.get('lesson') ?? 'all', activity: params.get('activity') ?? 'all',
    range: range === '7' || range === '30' || range === 'custom' ? range : 'all',
    start, end, page: Number.isSafeInteger(page) && page > 0 ? page : 1, error,
  }
}

export function inProgressDateRange(value: string, filters: ProgressFilters, now = new Date()) {
  if (filters.error) return false
  if (filters.range === 'all') return true
  const day = vietnamDateKey(value)
  if (!day) return false
  let { start, end } = filters
  if (filters.range === '7' || filters.range === '30') {
    end = vietnamDateKey(now)
    const first = new Date(`${end}T00:00:00Z`)
    first.setUTCDate(first.getUTCDate() - Number(filters.range) + 1)
    start = first.toISOString().slice(0, 10)
  }
  return day >= start && day <= end
}

export function profileExerciseType(point: StudentProfile['points'][number]) {
  return point.exerciseSubmission?.activity.exercise_type ?? point.practiceSession?.exercise_type
}

export function filterProfilePoints(points: StudentProfile['points'], subjectId: string, filters: ProgressFilters, now = new Date()) {
  const stream = filters.tab === 'practice' ? 'SELF_PRACTICE' : 'ASSIGNED'
  return points.filter(point => point.classroom_subject_id === subjectId && point.stream === stream
    && (filters.lesson === 'all' || point.lesson_id === filters.lesson)
    && (filters.type === 'all' || profileExerciseType(point) === filters.type)
    && inProgressDateRange(point.occurred_at, filters, now))
    .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at) || b.id.localeCompare(a.id))
}

export function filterProfileNotebooks(notebooks: StudentResults['notebooks'], subjectId: string, filters: ProgressFilters, now = new Date()) {
  return notebooks.filter(item => item.assessment
    && item.period.activity.activity.classroom_subject_id === subjectId
    && (filters.activity === 'all' || item.period.activity.activity_id === filters.activity)
    && inProgressDateRange(item.assessment.reviewed_at, filters, now))
    .sort((a, b) => (b.assessment?.reviewed_at ?? '').localeCompare(a.assessment?.reviewed_at ?? '') || b.id.localeCompare(a.id))
}

export function paginateProgress<T>(items: T[], requestedPage: number) {
  const pages = Math.max(1, Math.ceil(items.length / 10))
  const page = Math.min(pages, Math.max(1, requestedPage))
  return { items: items.slice((page - 1) * 10, page * 10), page, pages }
}

export function latestChartEntries<T extends { id: string; occurredAt: string }>(entries: T[]): T[] {
  return [...entries].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.id.localeCompare(b.id)).slice(-10)
}

export type ProfilePointEntry = {
  reviewPath?: string
  id: string
  lessonTitle: string
  occurredAt: string
  earnedPoints: number
  maxPoints: number
  scorePercent: number
}

export function countPointsByStream(
  points: Array<{ classroom_subject_id: string; stream: 'ASSIGNED' | 'SELF_PRACTICE' }>,
  subjectIds: Set<string>,
) {
  let assigned = 0
  let selfPractice = 0
  for (const point of points) {
    if (!subjectIds.has(point.classroom_subject_id)) continue
    if (point.stream === 'ASSIGNED') assigned += 1
    else selfPractice += 1
  }
  return { assigned, selfPractice }
}

export function buildTrendChartPoints(entries: ProfilePointEntry[]): Array<{ x: number; y: number; entry: ProfilePointEntry }> {
  if (entries.length < 2) return []
  const ordered = [...entries].sort((a, b) => new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime())
  const width = 320
  const height = 108
  const padX = 16
  const padY = 14
  const spanX = width - padX * 2
  const spanY = height - padY * 2
  return ordered.map((entry, index) => {
    const ratioX = ordered.length === 1 ? 0.5 : index / (ordered.length - 1)
    const clampedScore = Math.max(0, Math.min(100, entry.scorePercent))
    const x = Math.round((padX + ratioX * spanX) * 10) / 10
    const y = Math.round((padY + ((100 - clampedScore) / 100) * spanY) * 10) / 10
    return { x, y, entry }
  })
}

export function summarizeSubjectNotebooks(
  notebooks: StudentResults['notebooks'] | undefined,
  classroomId: string,
  subjectName: string,
) {
  const finalized = (notebooks ?? []).filter(
    (item) =>
      item.assessment !== null &&
      item.period.activity.activity.classroomSubject.classroom.id === classroomId &&
      item.period.activity.activity.classroomSubject.subject.name === subjectName,
  )
  let recorded = 0
  let needsSupport = 0
  for (const notebook of finalized) {
    for (const row of notebook.assessment?.results ?? []) {
      if (row.status === 'RECORDED') recorded += 1
      if (row.status === 'NEEDS_SUPPLEMENTATION') needsSupport += 1
    }
  }
  return { count: finalized.length, recorded, needsSupport }
}
