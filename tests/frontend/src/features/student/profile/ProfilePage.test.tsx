import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { ProfilePage } from '../../../../../../frontend/src/features/student/profile/ProfilePage'

const state = vi.hoisted(() => ({ current: true, error: '', loading: false }))
afterEach(() => { state.current = true; state.error = ''; state.loading = false })
const membership = (id: string) => ({ classroom: { id, name: id, academicYear: '2026-2027', status: 'ACTIVE' }, leftAt: id === 'old' ? '2025-01-01' : null, subjects: [{ id: `${id}-s`, name: 'Sử', lessons: [{ id: 'l', title: 'Bài học' }] }] })
const points = Array.from({ length: 23 }, (_, i) => ({ id: String(i).padStart(2,'0'), exercise_submission_id: `submission-${i}`, classroom_subject_id: 'current-s', stream: 'ASSIGNED', lesson_id: 'l', lesson: { id: 'l', title: `Lesson ${i}` }, occurred_at: '2026-12-03T01:00:00Z', earned_points: 4, max_points: 5, exerciseSubmission: { activity: { exercise_type: 'QUIZ', activity: { title: `Bài ${i}` } } } }))
const notebook = { id: 'notebook-1', period: { id: 'period', period_no: 2, activity: { activity_id: 'n', activity: { title: 'Vở sử', classroom_subject_id: 'current-s', classroomSubject: { classroom: { id: 'current' }, subject: { name: 'Sử' } } } } }, assessment: { reviewed_at: '2026-12-03T01:00:00Z', teacher_comment: 'Cần viết rõ hơn', results: [{ status: 'RECORDED' }, { status: 'NEEDS_SUPPLEMENTATION' }] } }
const otherNotebook = { ...notebook, id: 'notebook-2', period: { ...notebook.period, activity: { ...notebook.period.activity, activity_id: 'n2', activity: { ...notebook.period.activity.activity, title: 'Vở khác' } } } }
vi.mock('../../../../../../frontend/src/lib/api/useApiData', () => ({ useApiData: (path: string) => ({
  loading: path.endsWith('results') && state.loading, error: path.endsWith('results') ? state.error : '',
  data: path.endsWith('workspace') ? { current: state.current ? membership('current') : null, history: [membership('old')] }
    : path.endsWith('profile') ? { points, progress: [] } : { notebooks: [notebook, otherNotebook], exercises: [] },
}) }))
function html(query = '') { return renderToStaticMarkup(<MemoryRouter initialEntries={[`/student/profile?${query}`]}><ProfilePage /></MemoryRouter>) }
function summary(markup: string) { return markup.match(/<section[^>]*aria-label="Nhận xét chung"[\s\S]*?<\/section>/)?.[0] }

it('renders only one detail tab and ten newest rows with a compact, labelled ten-point chart', () => {
  const page = html()
  expect(page).toContain('aria-label="Nhận xét chung"')
  expect(page).toContain('>Bài tập</button>')
  expect(page).toContain('>Luyện tập</button>')
  expect(page).toContain('>Nhận xét vở</button>')
  expect(page).toContain('Bài tập 80.0%')
  expect(page).not.toContain('Môn theo dõi')
  expect(page).toContain('10/23 kết quả')
  expect(page).toContain('Trang 1/3')
  expect(page.match(/class="profile-result-row"/g)).toHaveLength(10)
  expect(page).toContain('100%')
  expect(page).toContain('Điểm quy đổi theo phần trăm')
  expect(page).not.toContain('Cần viết rõ hơn')
})
it('keeps general comment independent of tab/subject/date/page filters and shows date validation', () => {
  expect(summary(html())).toBe(summary(html('tab=practice&subject=invalid&range=custom&start=2026-12-04&end=2026-12-01&page=2')))
  expect(html('range=custom&start=2026-12-04&end=2026-12-01')).toContain('Từ ngày phải trước')
})
it('shows finalized notebook criteria and exact result link with no numerical chart', () => {
  const page = html('tab=notebooks&activity=n')
  expect(page).toContain('Cần viết rõ hơn')
  expect(page).toContain('Đợt 2')
  expect(page).toContain('result=notebook%3Anotebook-1')
  expect(page).not.toContain('result=notebook%3Anotebook-2')
  expect(page).toContain('value="n"')
  expect(page).toContain('value="n2"')
  expect(page).toContain('Chọn hoạt động<select')
  expect(page).not.toContain('Điểm quy đổi theo phần trăm')
  expect(page).not.toContain('Trắc nghiệm')
})
it('defaults to historical subjects without current class and resets invalid lesson selection', () => {
  state.current = false
  const old = html()
  expect(old).toContain('value="old-s"')
  expect(old).toContain('lớp đã học')
  state.current = true
  expect(html('subject=invalid&lesson=invalid')).toContain('10/23 kết quả')
})
it('does not turn notebook API loading/failure into a successful learning comment', () => {
  state.error = 'Không kết nối được'
  expect(html()).toContain('Chưa thể nhận xét đầy đủ')
  expect(html('tab=notebooks')).toContain('Không kết nối được')
  state.error = ''; state.loading = true
  expect(html()).toContain('Đang tải nhận xét chung')
})
