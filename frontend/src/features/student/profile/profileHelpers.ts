import type { StudentResults } from '../../../lib/api/student'

export type ProfilePointEntry = {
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
