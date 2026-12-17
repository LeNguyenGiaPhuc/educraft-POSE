import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { withStudentScenario } from '../../../../../frontend/src/features/student/useStudentScenario'
import { PracticePage } from '../../../../../frontend/src/features/student/practice/PracticePage'
import { SubjectsPage } from '../../../../../frontend/src/features/student/subjects/SubjectsPage'
import { ActivitiesPage } from '../../../../../frontend/src/features/student/activities/ActivitiesPage'
import { StudentAssistantDrawer } from '../../../../../frontend/src/features/student/assistant/StudentAssistantDrawer'

const scope = vi.hoisted(() => ({ hasCurrent: true }))
afterEach(() => { scope.hasCurrent = true })

const member = (id: string) => ({ classroom: { id, name: id, academicYear: '2026-2027', status: 'ACTIVE' }, subjects: [{ id: `${id}-subject`, name: `${id}-subject`, lessons: [], teacher: null }] })
vi.mock('../../../../../frontend/src/lib/api/useApiData', () => ({ useApiData: (path: string) => ({
  data: path === '/student/workspace' ? { student: { name: 'Demo' }, current: scope.hasCurrent ? member('Current') : null, history: [member('History-A'), member('History-B')] } : [], loading: false, error: '',
}) }))
vi.mock('../../../../../frontend/src/features/student/assistant/useStudentChat', () => ({ useStudentChat: () => ({
  timeline: { subjects: [], messages: [], readOnly: false }, loading: false, sending: false, error: '', notice: '', draft: '', setDraft() {}, send() {},
}) }))

it('shows subjects from every former class', () => {
  const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/student/subjects?class=history']}><SubjectsPage /></MemoryRouter>)
  expect(html).toContain('History-A-subject')
  expect(html).toContain('History-B-subject')
})
it('keeps the activities scope selector enabled in history', () => {
  const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/student/activities?class=history']}><ActivitiesPage /></MemoryRouter>)
  expect(html).not.toMatch(/<select disabled=""><option value="current">/)
})
it.each(['class=history', 'scenario=history-only'])('keeps chat read-only in history even with a current class: %s', (scope) => {
  const html = renderToStaticMarkup(<MemoryRouter initialEntries={[`/student?assistant=open&${scope}`]}><StudentAssistantDrawer /></MemoryRouter>)
  expect(html).not.toContain('student-chat-composer')
  expect(html).toContain('student-chat-readonly')
})

it('offers access to historical activities when the student has no current class', () => {
  scope.hasCurrent = false
  const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/student/activities?view=results']}><ActivitiesPage /></MemoryRouter>)
  expect(html).toContain('value="history"')
  expect(html).toContain('Chưa có lớp hiện tại')
})

it.each(['current', 'history-only'] as const)('preserves unrelated query values when switching scope to %s', (next) => {
  const params = new URLSearchParams('class=history&scenario=history-only&subject=old&activity=old&view=results&assistant=open&session=practice')
  const updated = withStudentScenario(params, next)
  expect(updated.get('class')).toBe(next === 'history-only' ? 'history' : null)
  for (const key of ['scenario', 'subject', 'activity']) expect(updated.has(key)).toBe(false)
  expect(updated.get('view')).toBe('results')
  expect(updated.get('assistant')).toBe('open')
  expect(updated.get('session')).toBe('practice')
  expect(params.get('subject')).toBe('old')
})

it('keeps submitted practice history reachable without a current class', () => {
  scope.hasCurrent = false
  const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/student/practice?view=history&class=history']}><PracticePage /></MemoryRouter>)
  expect(html).toContain('Bài tự ôn đã nộp')
  expect(html).not.toContain('Chưa thể tạo bài tự ôn')
})
