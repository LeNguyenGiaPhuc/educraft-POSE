import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { PracticePage } from '../../../../../../frontend/src/features/student/practice/PracticePage'

vi.mock('../../../../../../frontend/src/lib/api/useApiData', () => ({
  useApiData: () => ({ data: { history: [], current: { classroom: { id: 'class', name: '11A', status: 'ACTIVE' }, subjects: [{ id: 'subject-1', name: 'Lịch sử', lessons: [] }] } }, loading: false, error: '' }),
}))
vi.mock('../../../../../../frontend/src/features/student/useStudentScenario', () => ({
  useStudentScenario: () => ({ scenario: 'current' }),
}))
vi.mock('../../../../../../frontend/src/features/student/ScenarioControl', () => ({
  StudentScenarioControl: () => null,
}))
vi.mock('../../../../../../frontend/src/features/student/practice/usePracticeGrading', () => ({
  usePracticeGrading: () => ({
    session: {
      id: 'saved-session', exerciseType: 'WRITTEN', difficulty: 'BASIC', questionCount: 1,
      status: 'GRADED', submittedAt: '2026-12-03T00:00:00Z', completedAt: '2026-12-03T00:00:05Z',
      totalScore: 5, questions: [],
    },
    loading: false, error: '', retry: vi.fn(),
  }),
}))

describe('restored practice session', () => {
  it('shows the saved question count, question type and difficulty when reopened', () => {
    const markup = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/student/practice?subject=subject-1&session=saved-session']}>
        <PracticePage />
      </MemoryRouter>,
    )

    expect(markup).toContain('1 câu')
    expect(markup).toContain('Tự luận ngắn')
    expect(markup).toContain('Cơ bản')
    expect(markup).not.toContain('Trắc nghiệm')
    expect(markup).not.toContain('đang chờ chấm; chưa có điểm')
  })
})
