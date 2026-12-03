import { expect, it } from 'vitest'
import type { StudentProfile, StudentResults } from '../../../../../../frontend/src/lib/api/student'
import { summarizeLearning } from '../../../../../../frontend/src/features/student/profile/profileSummary'

const subjects = [{ id: 's', name: 'Sử' }, { id: 'm', name: 'Toán' }]
function point(id: string, score: number, subject = 's', stream = 'ASSIGNED', source = id) {
  return { id, classroom_subject_id: subject, stream, exercise_submission_id: stream === 'ASSIGNED' ? source : null, self_practice_session_id: stream === 'SELF_PRACTICE' ? source : null, lesson_id: id, lesson: { id, title: id }, earned_points: score, max_points: 100, occurred_at: `2026-12-01T00:${id.replace(/\D/g, '').padStart(2,'0')}:00Z` } as StudentProfile['points'][number]
}
it('averages attempts equally after summing lesson rows and excludes other classes/invalid scores', () => {
  const result = summarizeLearning([point('1', 100, 's', 'ASSIGNED', 'one'), point('2', 0, 's', 'ASSIGNED', 'one'), point('3', 100), point('4', 0, 'other'), { ...point('5', 80), max_points: 0 }], [], [], subjects, false)
  expect(result.assignedAverage).toBe(75)
  expect(result.assignedCount).toBe(2)
  expect(result.text).toContain('chưa đủ')
})
it('requires six attempts, uses unrounded five-point threshold and describes opposing trends', () => {
  const up = [50,50,50,55,55,55].map((v,i) => point(String(i),v))
  expect(summarizeLearning(up.slice(1), [], [], subjects, false).trends).toEqual([])
  expect(summarizeLearning(up, [], [], subjects, false).trends[0].direction).toBe('up')
  expect(summarizeLearning(up.map(p => ({ ...p, earned_points: Number(p.earned_points) === 55 ? 54.99 : 50 })), [], [], subjects, false).trends[0].direction).toBe('stable')
  const down = [80,80,80,70,70,70].map((v,i) => point(String(i),v,'m','SELF_PRACTICE'))
  const result = summarizeLearning([...up,...down], [], [], subjects, false)
  expect(result.text).toContain('chưa đồng đều')
  expect(result.text).toContain('Sử · bài tập')
  expect(result.text).toContain('Toán · luyện tập')
})
it('uses persisted difficulties (at most two), handles no data and notebook-only data without numerical grades', () => {
  const progress = ['1','2','3'].map(id => ({ lesson_id: id, stream: 'SELF_PRACTICE', has_difficulty: true, lesson: { id, title: `Bài ${id}`, classroom_subject_id: 's' } })) as StudentProfile['progress']
  const result = summarizeLearning([], progress, [], subjects, true)
  expect(result.text).toContain('lớp đã học')
  expect(result.reviewLessons).toHaveLength(2)
  const notebooks = [{ assessment: { results: [{ status: 'NEEDS_SUPPLEMENTATION' }] }, period: { activity: { activity: { classroom_subject_id: 's' } } } }] as StudentResults['notebooks']
  const only = summarizeLearning([], [], notebooks, subjects, false)
  expect(only.text).toContain('nhận xét vở')
  expect(only.assignedAverage).toBeNull()
  expect(summarizeLearning([], [], [], subjects, false).text).toContain('Chưa có kết quả đã chấm hoặc nhận xét vở đã chốt')
})
