import type { StudentProfile, StudentResults } from '../../../lib/api/student'

type Subject = { id: string; name: string }
type Attempt = { id: string; subjectId: string; stream: string; occurredAt: string; earned: number; max: number }
export type LearningTrend = { subject: string; stream: string; direction: 'up' | 'down' | 'stable' }

export function summarizeLearning(
  points: StudentProfile['points'], progress: StudentProfile['progress'],
  notebooks: StudentResults['notebooks'], subjects: Subject[], history: boolean,
) {
  const subjectNames = new Map(subjects.map(subject => [subject.id, subject.name]))
  const attempts = new Map<string, Attempt>()
  // One submission can produce several lesson rows. Sum those before averaging attempts.
  for (const point of points) {
    if (!subjectNames.has(point.classroom_subject_id)) continue
    const earned = Number(point.earned_points)
    const max = Number(point.max_points)
    const sourceId = point.exercise_submission_id ?? point.self_practice_session_id
    if (!sourceId || !Number.isFinite(earned) || !Number.isFinite(max) || max <= 0) continue
    const key = `${point.classroom_subject_id}:${point.stream}:${sourceId}`
    const existing = attempts.get(key)
    if (existing) {
      existing.earned += earned
      existing.max += max
      if (point.occurred_at > existing.occurredAt) existing.occurredAt = point.occurred_at
    } else {
      attempts.set(key, { id: sourceId, subjectId: point.classroom_subject_id, stream: point.stream, occurredAt: point.occurred_at, earned, max })
    }
  }
  const groups = new Map<string, Attempt[]>()
  let assignedSum = 0
  let assignedCount = 0
  let practiceSum = 0
  let practiceCount = 0
  for (const attempt of attempts.values()) {
    const percent = Math.max(0, Math.min(100, attempt.earned / attempt.max * 100))
    if (attempt.stream === 'ASSIGNED') { assignedSum += percent; assignedCount++ }
    else { practiceSum += percent; practiceCount++ }
    const key = `${attempt.subjectId}:${attempt.stream}`
    const group = groups.get(key) ?? []
    group.push(attempt)
    groups.set(key, group)
  }
  const trends: LearningTrend[] = []
  for (const group of groups.values()) {
    if (group.length < 6) continue
    group.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.id.localeCompare(b.id))
    const recent = group.slice(-6).map(row => Math.max(0, Math.min(100, row.earned / row.max * 100)))
    const change = (recent[3] + recent[4] + recent[5] - recent[0] - recent[1] - recent[2]) / 3
    let direction: LearningTrend['direction'] = 'stable'
    if (change >= 5) direction = 'up'
    else if (change <= -5) direction = 'down'
    trends.push({ subject: subjectNames.get(group[0].subjectId) ?? '', stream: group[0].stream, direction })
  }
  const reviewLessons: string[] = []
  const seen = new Set<string>()
  for (const row of progress) {
    const subject = subjectNames.get(row.lesson.classroom_subject_id)
    const key = `${row.lesson.classroom_subject_id}:${row.lesson_id}`
    if (!subject || !row.has_difficulty || seen.has(key)) continue
    seen.add(key)
    if (reviewLessons.length < 2) reviewLessons.push(`${row.lesson.title} (${subject})`)
  }
  let notebookCount = 0
  let needsSupport = 0
  for (const notebook of notebooks) {
    if (!notebook.assessment || !subjectNames.has(notebook.period.activity.activity.classroom_subject_id)) continue
    notebookCount++
    for (const result of notebook.assessment.results) if (result.status === 'NEEDS_SUPPLEMENTATION') needsSupport++
  }
  const sentences: string[] = []
  const scope = history ? 'Phạm vi lớp đã học: ' : ''
  if (attempts.size === 0) {
    if (notebookCount) sentences.push(`${scope}Đã có ${notebookCount} nhận xét vở được chốt${needsSupport ? ', còn tiêu chí cần bổ sung' : ''}; chưa có điểm đã chấm để nhận xét xu hướng.`)
    else sentences.push(`${scope}Chưa có kết quả đã chấm hoặc nhận xét vở đã chốt để nhận xét.`)
  } else {
    sentences.push(`${scope}Nhận xét dựa trên các bài đã chấm của ${history ? 'các lớp đã học' : 'lớp hiện tại'}; bài đang xử lý chưa được tính.`)
    if (trends.length === 0) sentences.push('Dữ liệu hiện có chưa đủ 6 bài trong cùng môn và nhóm để xác định xu hướng.')
    else {
      const up = trends.find(trend => trend.direction === 'up')
      const down = trends.find(trend => trend.direction === 'down')
      const describe = (trend: LearningTrend) => `${trend.subject} · ${trend.stream === 'ASSIGNED' ? 'bài tập' : 'luyện tập'}`
      if (up && down) sentences.push(`Kết quả chưa đồng đều: ${describe(up)} tăng, còn ${describe(down)} giảm ở 3 bài gần nhất so với 3 bài trước.`)
      else if (up) sentences.push(`${describe(up)} có kết quả tăng ở 3 bài gần nhất so với 3 bài trước; các nhóm khác cần xem riêng.`)
      else if (down) sentences.push(`${describe(down)} có kết quả giảm ở 3 bài gần nhất so với 3 bài trước, em nên xem lại phần này.`)
      else sentences.push('Các nhóm đủ 6 bài đang tương đối ổn định khi so 3 bài gần nhất với 3 bài trước.')
    }
  }
  if (reviewLessons.length) sentences.push(`Theo tiến độ đã lưu, em nên ôn thêm: ${reviewLessons.join('; ')}.`)
  return {
    text: sentences.join(' '), trends, reviewLessons,
    assignedAverage: assignedCount ? assignedSum / assignedCount : null, assignedCount,
    practiceAverage: practiceCount ? practiceSum / practiceCount : null, practiceCount,
  }
}
