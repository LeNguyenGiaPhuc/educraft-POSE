import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { StudentWorkspace } from '../../../../../frontend/src/lib/api/student'
import { StudentScenarioControl } from '../../../../../frontend/src/features/student/ScenarioControl'
import { useStudentScenario } from '../../../../../frontend/src/features/student/useStudentScenario'
import { StudentOverviewPage } from '../../../../../frontend/src/features/student/OverviewPage'

const state = vi.hoisted(() => ({ read: vi.fn() }))
vi.mock('../../../../../frontend/src/lib/api/useApiData', () => ({ useApiData: (path: string) => state.read(path) }))

const membership = {
  enrollmentId: 'enrollment', joinedAt: '2026-09-01', leftAt: null,
  classroom: { id: 'class', name: 'Lớp demo', gradeLevel: 11, academicYear: '2026-2027', status: 'ACTIVE' as const },
  subjects: [],
}
const workspace: StudentWorkspace = {
  student: { id: 'student', username: 'demo', name: 'Học sinh demo' }, current: membership, history: [membership],
}

function ScopeProbe({ data }: { data: StudentWorkspace | null }) {
  const scope = useStudentScenario(data)
  return <span>{scope.scenario}</span>
}

beforeEach(() => {
  state.read.mockReset().mockImplementation((path: string) => ({ data: path === '/student/workspace' ? workspace : [], loading: false, error: '' }))
})

function renderScope(data: StudentWorkspace | null, query = '') {
  return renderToStaticMarkup(<MemoryRouter initialEntries={[`/student${query}`]}><ScopeProbe data={data} /></MemoryRouter>)
}

describe('Student workspace snapshot', () => {
  it('derives class scope from the supplied snapshot without requesting data', () => {
    expect(renderScope(workspace)).toContain('current')
    expect(renderScope(workspace, '?class=history')).toContain('history-only')
    expect(renderScope({ ...workspace, current: null }, '?class=history')).toContain('history-only')
    expect(renderScope(workspace, '?scenario=history-only')).toContain('history-only')
    expect(renderScope(null)).toContain('unassigned')
    expect(renderScope({ ...workspace, current: null, history: [] })).toContain('unassigned')
    expect(state.read).not.toHaveBeenCalled()
  })

  it('renders the selector from supplied data without extra fetches', () => {
    const html = renderToStaticMarkup(<MemoryRouter><StudentScenarioControl workspace={workspace} scenario="current" onScenarioChange={() => {}} /></MemoryRouter>)
    expect(html).toContain('Lớp hiện tại · Lớp demo')
    expect(html).toContain('Lớp đã học')
    expect(state.read).not.toHaveBeenCalled()
  })

  it('loads workspace once across overview, scope hook and class selector', () => {
    const html = renderToStaticMarkup(<MemoryRouter><StudentOverviewPage /></MemoryRouter>)
    expect(html).toContain('Lớp hiện tại · Lớp demo')
    expect(state.read.mock.calls.filter(([path]) => path === '/student/workspace')).toHaveLength(1)
  })

  it('keeps loading and error states without starting hidden selector requests', () => {
    state.read.mockReturnValue({ data: null, loading: true, error: '' })
    expect(renderToStaticMarkup(<MemoryRouter><StudentOverviewPage /></MemoryRouter>)).toContain('Đang tải không gian học tập')
    expect(state.read.mock.calls.filter(([path]) => path === '/student/workspace')).toHaveLength(1)

    state.read.mockClear().mockReturnValue({ data: null, loading: false, error: 'Không có kết nối' })
    const html = renderToStaticMarkup(<MemoryRouter><StudentOverviewPage /></MemoryRouter>)
    expect(html).toContain('Không tải được dữ liệu học tập')
    expect(html).not.toContain('Lớp hiện tại')
    expect(state.read.mock.calls.filter(([path]) => path === '/student/workspace')).toHaveLength(1)
  })

  it('uses a new supplied account snapshot instead of retaining previous class data', () => {
    expect(renderScope(workspace)).toContain('current')
    expect(renderScope({ ...workspace, student: { id: 'other', username: 'other', name: 'Other' }, current: null, history: [] })).toContain('unassigned')
    expect(state.read).not.toHaveBeenCalled()
  })
})
