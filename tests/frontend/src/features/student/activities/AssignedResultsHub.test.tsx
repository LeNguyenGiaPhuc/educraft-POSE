import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import type { StudentActivity, StudentResults, StudentWorkspace } from '../../../../../../frontend/src/lib/api/student'

const mockUseApiData = vi.fn()

vi.mock('../../../../../../frontend/src/lib/api/useApiData', () => ({
  useApiData: (...args: unknown[]) => mockUseApiData(...args),
}))

import { ActivitiesPage } from '../../../../../../frontend/src/features/student/activities/ActivitiesPage'
import { ExerciseWork } from '../../../../../../frontend/src/features/student/activities/ExerciseWork'
import { NotebookWork } from '../../../../../../frontend/src/features/student/activities/NotebookWork'
import { ResultsPanel } from '../../../../../../frontend/src/features/student/results/ResultsPage'
import { StudentOverviewPage } from '../../../../../../frontend/src/features/student/OverviewPage'

const workspaceFixture: StudentWorkspace = {
  student: { id: 'stu-1', name: 'Nguyễn Văn An', username: 'an' },
  current: {
    classroom: { id: 'cls-1', name: '11A2', academicYear: '2026-2027', gradeLevel: 11, status: 'ACTIVE' },
    joinedAt: '2026-09-01T00:00:00.000Z',
    leftAt: null,
    subjects: [{ id: 'cs-1', name: 'Lịch sử', publishedLessonCount: 2, publishedActivityCount: 2 }],
  },
  history: [],
}

const notebookActivityFixture: StudentActivity = {
  id: 'act-nb-1',
  classroom_subject_id: 'cs-1',
  title: 'Kiểm tra vở giữa kỳ',
  kind: 'NOTEBOOK_CHECK',
  status: 'PUBLISHED',
  published_at: '2026-11-20T01:00:00.000Z',
  closes_at: '2026-12-20T16:00:00.000Z',
  classroomSubject: {
    classroom: { id: 'cls-1', name: '11A2' },
    subject: { id: 'sub-1', name: 'Lịch sử' },
  },
  notebookCheck: {
    criteria: [{ id: 'c1', content: 'Ghi đủ ý chính bài học' }],
    periods: [
      {
        id: 'per-1',
        period_no: 1,
        due_at: '2026-12-20T16:00:00.000Z',
        closed_at: null,
        submissions: [
          {
            id: 'subm-1',
            status: 'FINALIZED',
            submitted_at: '2026-11-25T09:00:00.000Z',
            files: [{ id: 'f1', mime_type: 'image/png', byte_size: 20480, sort_order: 1 }],
            assessment: {
              reviewed_at: '2026-11-26T09:00:00.000Z',
              evaluator: { full_name: 'Cô Hà' },
              results: [
                { criterion: { content: 'Ghi đủ ý chính bài học' }, status: 'RECORDED', note: 'Đủ ý' },
                { criterion: { content: 'Có sơ đồ tóm tắt' }, status: 'NEEDS_SUPPLEMENTATION', note: null },
                { criterion: { content: 'Bài tập ví dụ' }, status: 'UNDETERMINED', note: null },
              ],
            },
          },
        ],
      },
    ],
  },
}

const resultsFixture: StudentResults = {
  exercises: [
    {
      id: 'ex-res-1',
      submitted_at: '2026-11-24T08:00:00.000Z',
      grading_status: 'GRADED',
      total_score: 9,
      activity: {
        activity: {
          title: 'Ôn tập nhà Lý',
          classroomSubject: { classroom: { id: 'cls-1', name: '11A2' }, subject: { id: 'sub-1', name: 'Lịch sử' } },
        },
      },
      answers: [
        {
          question_id: 'q1',
          answer: 'Thăng Long',
          earned_points: 9,
          explanation: 'Đúng định đô năm 1010.',
          question: {
            id: 'q1',
            prompt: 'Vua Lý Thái Tổ dời đô về đâu?',
            max_points: 10,
            lesson: { id: 'les-1', title: 'Nhà Lý' },
            citations: [],
          },
          citations: [],
        },
      ],
      scoreResults: [{ earned_points: 9, max_points: 10, lesson: { id: 'les-1', title: 'Nhà Lý' } }],
    },
  ],
  notebooks: [
    {
      id: 'nb-res-1',
      submitted_at: '2026-11-25T09:00:00.000Z',
      period: {
        activity: {
          activity: {
            title: 'Kiểm tra vở giữa kỳ',
            classroomSubject: { classroom: { id: 'cls-1', name: '11A2' }, subject: { id: 'sub-1', name: 'Lịch sử' } },
          },
          criteria: [{ id: 'c1', content: 'Ghi đủ ý chính bài học' }],
        },
      },
      assessment: {
        reviewed_at: '2026-11-26T09:00:00.000Z',
        teacher_comment: 'Cần bổ sung thêm ví dụ.',
        evaluator: { full_name: 'Cô Hà' },
        results: [{ status: 'NEEDS_SUPPLEMENTATION', note: 'Thiếu 1 mục', criterion: { id: 'c1', content: 'Ghi đủ ý chính bài học' } }],
      },
    },
  ],
}

describe('Student unified Assigned & Results views', () => {
  it('shows only the selected historical class subject result when classes share a subject name', () => {
    const firstClass = { ...workspaceFixture.current!, classroom: { ...workspaceFixture.current!.classroom, id: 'old-1', name: '10A1' }, subjects: [{ ...workspaceFixture.current!.subjects[0], id: 'old-subject-1' }] }
    const secondClass = { ...workspaceFixture.current!, classroom: { ...workspaceFixture.current!.classroom, id: 'old-2', name: '10A2' }, subjects: [{ ...workspaceFixture.current!.subjects[0], id: 'old-subject-2' }] }
    const workspace = { ...workspaceFixture, current: null, history: [firstClass, secondClass] }
    const firstResult = { ...resultsFixture.exercises[0], id: 'first', activity: { activity: { ...resultsFixture.exercises[0].activity.activity, title: 'Bài lớp 10A1', classroomSubject: { classroom: { id: 'old-1', name: '10A1' }, subject: { id: 'sub-1', name: 'Lịch sử' } } } } }
    const secondResult = { ...firstResult, id: 'second', activity: { activity: { ...firstResult.activity.activity, title: 'Bài lớp 10A2', classroomSubject: { classroom: { id: 'old-2', name: '10A2' }, subject: { id: 'sub-1', name: 'Lịch sử' } } } } }
    const firstNotebook = { ...resultsFixture.notebooks[0], id: 'notebook-first', period: { activity: { ...resultsFixture.notebooks[0].period.activity, activity: { ...resultsFixture.notebooks[0].period.activity.activity, title: 'Vở lớp 10A1', classroomSubject: firstResult.activity.activity.classroomSubject } } } }
    const secondNotebook = { ...firstNotebook, id: 'notebook-second', period: { activity: { ...firstNotebook.period.activity, activity: { ...firstNotebook.period.activity.activity, title: 'Vở lớp 10A2', classroomSubject: secondResult.activity.activity.classroomSubject } } } }
    mockUseApiData.mockImplementation((path: string) => path === '/student/results'
      ? { data: { exercises: [firstResult, secondResult], notebooks: [firstNotebook, secondNotebook] }, loading: false, error: '' }
      : { data: workspace, loading: false, error: '' })

    const html = renderToStaticMarkup(<MemoryRouter><ResultsPanel historyScope subjectFilter="old-subject-1" workspace={workspace} /></MemoryRouter>)
    expect(html).toContain('Bài lớp 10A1')
    expect(html).not.toContain('Bài lớp 10A2')
    expect(html).toContain('Vở lớp 10A1')
    expect(html).not.toContain('Vở lớp 10A2')
  })

  it('ignores a subject filter from another class when opening historical activities', () => {
    const history = { ...workspaceFixture.current!, classroom: { ...workspaceFixture.current!.classroom, id: 'old-1', name: '10A1' }, subjects: [{ ...workspaceFixture.current!.subjects[0], id: 'old-subject-1' }] }
    const workspace = { ...workspaceFixture, history: [history] }
    const activity = { ...notebookActivityFixture, id: 'old-activity', classroom_subject_id: 'old-subject-1', title: 'Vở lớp cũ' }
    mockUseApiData.mockImplementation((path: string) => {
      if (path === '/student/workspace') return { data: workspace, loading: false, error: '' }
      if (path === '/student/activities') return { data: [activity], loading: false, error: '' }
      return { data: resultsFixture, loading: false, error: '' }
    })

    const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/student/activities?class=history&subject=cs-1']}><ActivitiesPage /></MemoryRouter>)
    expect(html).toContain('Vở lớp cũ')
  })

  it('counts historical activities instead of reporting zero saved results', () => {
    const history = { ...workspaceFixture.current!, classroom: { ...workspaceFixture.current!.classroom, id: 'old-1', name: '10A1' }, subjects: [{ ...workspaceFixture.current!.subjects[0], id: 'old-subject-1', lessons: [] }] }
    const workspace = { ...workspaceFixture, current: null, history: [history] }
    const activity = { ...notebookActivityFixture, classroom_subject_id: 'old-subject-1' }
    mockUseApiData.mockImplementation((path: string) => path === '/student/workspace'
      ? { data: workspace, loading: false, error: '' }
      : { data: [activity], loading: false, error: '' })

    const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/student?class=history']}><StudentOverviewPage /></MemoryRouter>)
    expect(html).toMatch(/Hoạt động lớp cũ<\/p><strong>01<\/strong>/)
  })

  it('shows AI feedback and keeps image revision available while the period is open', () => {
    const period = notebookActivityFixture.notebookCheck!.periods[0]
    const original = period.submissions[0]
    const submission = { ...original, status: 'CURRENT', processing_status: 'PROCESSED',
      assessment: { ...original.assessment!, evaluator: null } }
    const activity = { ...notebookActivityFixture, notebookCheck: {
      ...notebookActivityFixture.notebookCheck!, periods: [{ ...period, due_at: '2099-01-01T00:00:00Z', submissions: [submission] }],
    } }
    const html = renderToStaticMarkup(<NotebookWork activity={activity} readOnly={false} />)
    expect(html).toContain('Kết quả AI')
    expect(html).toContain('Cần bổ sung')
    expect(html).toContain('Thêm ảnh vào bài hiện tại')
    expect(html).not.toContain('giáo viên đã chốt')
  })

  it('renders localized Vietnamese status labels in NotebookWork without leaking enum codes', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <NotebookWork readOnly={false} activity={notebookActivityFixture} />
      </MemoryRouter>,
    )

    expect(html).toContain('Đã chốt đánh giá')
    expect(html).toContain('Đã ghi nhận')
    expect(html).toContain('Cần bổ sung')
    expect(html).toContain('Chưa xác định')
    expect(html).not.toContain('FINALIZED')
    expect(html).not.toContain('NEEDS_SUPPLEMENTATION')
    expect(html).not.toContain('UNDETERMINED')
  })

  it('uses Vietnamese label Trắc nghiệm in ExerciseWork', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ExerciseWork
          readOnly={false}
          activity={{
            id: 'ex-1',
            classroomSubjectId: 'cs-1',
            title: 'Bài tập 1',
            kind: 'QUIZ',
            state: 'OPEN',
            dueAt: '2026-12-20T16:00:00.000Z',
            submitted: false,
            questions: [
              {
                id: 'q1',
                prompt: 'Câu 1',
                options: ['A', 'B'],
                lesson: 'Bài 1',
              },
            ],
          }}
        />
      </MemoryRouter>,
    )

    expect(html).toContain('Trắc nghiệm')
    expect(html).not.toContain('Quiz')
  })

  it('renders unified hub header and persistent tabs for ActivitiesPage and master-detail in ResultsPanel', () => {
    mockUseApiData.mockImplementation((path: string) => {
      if (path === '/student/workspace') return { data: workspaceFixture, loading: false, error: '' }
      if (path === '/student/activities') return { data: [notebookActivityFixture], loading: false, error: '' }
      if (path === '/student/results') return { data: resultsFixture, loading: false, error: '' }
      return { data: null, loading: false, error: '' }
    })

    const hubHtml = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/student/activities']}>
        <ActivitiesPage />
      </MemoryRouter>,
    )

    expect(hubHtml).toContain('Bài tập &amp; kết quả')
    expect(hubHtml).toContain('role="tablist"')
    expect(hubHtml).toContain('Kiểm tra vở giữa kỳ')

    const resultsHtml = renderToStaticMarkup(
      <MemoryRouter>
        <ResultsPanel historyScope={false} workspace={workspaceFixture} />
      </MemoryRouter>,
    )

    expect(resultsHtml).toContain('results-master-detail')
    expect(resultsHtml).toContain('Ôn tập nhà Lý')
    expect(resultsHtml).toContain('Kiểm tra vở giữa kỳ')
    expect(resultsHtml).toContain('Đã chốt vở')

    mockUseApiData.mockImplementation((path: string) => {
      if (path === '/student/workspace') return { data: workspaceFixture, loading: false, error: '' }
      if (path === '/student/results') return { data: { ...resultsFixture, exercises: [] }, loading: false, error: '' }
      return { data: null, loading: false, error: '' }
    })
    const notebookResultHtml = renderToStaticMarkup(
      <MemoryRouter>
        <ResultsPanel historyScope={false} workspace={workspaceFixture} />
      </MemoryRouter>,
    )
    expect(notebookResultHtml).toContain('Cần bổ sung')
    expect(notebookResultHtml).not.toContain('NEEDS_SUPPLEMENTATION')
  })
})

it('opens an explicitly selected notebook result from the URL and rejects an unavailable result', () => {
  mockUseApiData.mockImplementation((path: string) => ({ data: path === '/student/results' ? resultsFixture : workspaceFixture, loading: false, error: '' }));
  const selected = renderToStaticMarkup(<MemoryRouter initialEntries={['/student/activities?view=results&result=notebook:nb-res-1&from=progress&returnSubject=all']}><ResultsPanel historyScope={false} workspace={workspaceFixture} /></MemoryRouter>);
  expect(selected).toContain('Về tiến độ học tập');
  expect(selected).toContain('Giáo viên đánh giá:');
  const missing = renderToStaticMarkup(<MemoryRouter initialEntries={['/student/activities?view=results&result=exercise:missing']}><ResultsPanel historyScope={false} workspace={workspaceFixture} /></MemoryRouter>);
  expect(missing).toContain('Không tìm thấy kết quả trong phạm vi này');
  expect(missing).not.toContain('result-answers');
});
