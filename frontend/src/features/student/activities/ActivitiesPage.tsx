import { ArrowLeft, ArrowRight, BookCheck, ClipboardCheck, ClipboardList } from 'lucide-react'
import { useSearchParams } from 'react-router'
import type { AssignedExercise, ExerciseQuestion } from './activityTypes'
import type { StudentActivity, StudentWorkspace } from '../../../lib/api/student'
import { formatVietnamDateTime } from '../../../lib/date/format'
import { useApiData } from '../../../lib/api/useApiData'
import { StudentScenarioControl } from '../ScenarioControl'
import { useStudentScenario, withStudentScenario } from '../useStudentScenario'
import { ExerciseWork } from './ExerciseWork'
import { NotebookWork } from './NotebookWork'
import { ResultsPanel } from '../results/ResultsPage'
import './activities.css'

function toExercise(activity: StudentActivity): AssignedExercise | null {
  if (!activity.exercise) return null
  const submission = activity.exercise.submissions[0]
  const questions: ExerciseQuestion[] = activity.exercise.questions.map((question) => ({
    id: question.id,
    prompt: question.prompt,
    options: Array.isArray(question.options) ? question.options.filter((option): option is string => typeof option === 'string') : undefined,
    lesson: question.lesson.title,
  }))
  const submittedAnswers = submission
    ? Object.fromEntries(submission.answers.map((answer) => [answer.question_id, answer.answer]))
    : undefined
  return {
    id: activity.id,
    classroomSubjectId: activity.classroom_subject_id,
    title: activity.title,
    kind: activity.exercise.exercise_type,
    state: activity.status === 'PUBLISHED' && (!activity.closes_at || Date.parse(activity.closes_at) > Date.now()) ? 'OPEN' : 'CLOSED',
    dueAt: activity.closes_at ?? activity.published_at ?? new Date().toISOString(),
    submitted: Boolean(submission),
    questions,
    submittedAnswers,
    grading: submission?.grading_status as AssignedExercise['grading'],
  }
}

function activityKind(activity: StudentActivity) {
  if (activity.kind === 'NOTEBOOK_CHECK') return 'Kiểm tra vở'
  return activity.exercise?.exercise_type === 'QUIZ' ? 'Trắc nghiệm' : 'Tự luận ngắn'
}

export function ActivitiesPage() {
  const [params, setParams] = useSearchParams()
  const { data: workspace } = useApiData<StudentWorkspace>('/student/workspace')
  const { scenario, setScenario } = useStudentScenario(workspace)
  const { data: activities, loading, error } = useApiData<StudentActivity[]>('/student/activities')

  const view = params.get('view') === 'results' ? 'results' : 'assigned'
  const selectedId = params.get('activity') ?? ''
  const historyScope = scenario === 'history-only' || params.get('class') === 'history'
  const visibleMemberships = historyScope ? workspace?.history ?? [] : workspace?.current ? [workspace.current] : []
  const subjectIds = new Set(visibleMemberships.flatMap((membership) => membership.subjects.map((subject) => subject.id)))
  const requestedSubject = params.get('subject') ?? 'all'
  const subjectFilter = subjectIds.has(requestedSubject) ? requestedSubject : 'all'
  const subjects = visibleMemberships.flatMap((membership) =>
    membership.subjects.map((subject) => ({ ...subject, classroomName: membership.classroom.name }))
  )
  const items = (activities ?? []).filter((item) => subjectIds.has(item.classroom_subject_id))
  const visibleItems = items.filter((item) => subjectFilter === 'all' || item.classroom_subject_id === subjectFilter)
  const selected = visibleItems.find((item) => item.id === selectedId)
  const selectedSubject = selected && subjects.find((item) => item.id === selected.classroom_subject_id)

  function updateView(next: 'assigned' | 'results') {
    const updated = new URLSearchParams(params)
    if (next === 'assigned') updated.delete('view')
    else updated.set('view', 'results')
    updated.delete('activity')
    updated.delete('result')
    setParams(updated)
  }

  function selectActivity(activityId: string) {
    const updated = new URLSearchParams(params)
    if (activityId) updated.set('activity', activityId)
    else updated.delete('activity')
    setParams(updated)
  }

  if (loading) return <div className="page-content student-page"><p role="status">Đang tải hoạt động…</p></div>
  if (error) return <div className="page-content student-page"><section className="panel student-empty" role="alert"><h2>Không tải được hoạt động</h2><p>{error}</p></section></div>

  return (
    <div className="page-content student-page activity-hub">
      <header className="page-heading activity-heading student-studio-hero student-studio-hero--page student-studio-hero--butter">
        <div>
          <h1>Bài tập & kết quả</h1>
          <p>
            {view === 'results'
              ? 'Xem điểm bài tập, trích dẫn nguồn và phản hồi kiểm tra vở theo từng tiêu chí.'
              : 'Làm bài tập được giao, nộp ảnh vở và theo dõi hạn nộp từng môn.'}
          </p>
        </div>
      </header>

      <div className="activity-tabs" role="tablist" aria-label="Nội dung hoạt động">
        <button type="button" role="tab" aria-selected={view === 'assigned'} onClick={() => updateView('assigned')}>
          <ClipboardList size={17} aria-hidden="true" /> Bài được giao
        </button>
        <button type="button" role="tab" aria-selected={view === 'results'} onClick={() => updateView('results')}>
          <BookCheck size={17} aria-hidden="true" /> Kết quả
        </button>
      </div>

      {scenario === 'unassigned' && Boolean(workspace?.history.length) && (
        <StudentScenarioControl workspace={workspace} scenario={scenario} onScenarioChange={setScenario} />
      )}
      {scenario === 'unassigned' ? (
        <section className="panel student-empty">
          <ClipboardCheck size={30} aria-hidden="true" />
          <h2>Chưa có bài được giao</h2>
          <p>Hoạt động sẽ xuất hiện sau khi em được xếp vào một lớp đang hoạt động.</p>
        </section>
      ) : (
        <>
          {!selected && (
            <div className="activity-filters">
              <label>
                Phạm vi lớp
                <select
                  value={historyScope ? 'history' : 'current'}
                  onChange={(event) => {
                    setParams(withStudentScenario(params, event.target.value === 'history' ? 'history-only' : 'current'))
                  }}
                >
                  <option value="current" disabled={!workspace?.current}>Lớp hiện tại · {workspace?.current?.classroom.name ?? '—'}</option>
                  <option value="history" disabled={!workspace?.history.length}>Lớp đã học · chỉ xem</option>
                </select>
              </label>

              <label>
                Môn học
                <select
                  value={subjectFilter}
                  onChange={(event) => {
                    const nextSubject = event.target.value
                    const updated = new URLSearchParams(params)
                    if (nextSubject === 'all') updated.delete('subject')
                    else updated.set('subject', nextSubject)
                    updated.delete('activity')
                    updated.delete('result')
                    setParams(updated)
                  }}
                >
                  <option value="all">Tất cả môn</option>
                  {subjects.map((subject) => <option value={subject.id} key={subject.id}>{subject.name}{historyScope ? ` · ${subject.classroomName}` : ''}</option>)}
                </select>
              </label>
            </div>
          )}

          {historyScope && (
            <p className="student-notice" role="status">
              Lớp đã học đang ở chế độ chỉ xem; em vẫn xem lại được bài nộp và kết quả trước đây.
            </p>
          )}

          {view === 'results' ? (
            workspace && <ResultsPanel historyScope={historyScope} subjectFilter={subjectFilter} workspace={workspace} />
          ) : selected ? (
            <section className="activity-detail-page" aria-live="polite">
              <button type="button" className="activity-back-button" onClick={() => selectActivity('')}>
                <ArrowLeft size={16} aria-hidden="true" /> Về danh sách bài
              </button>
              <div className="activity-detail-title">
                <div>
                  <span>{selectedSubject?.name} · {selectedSubject?.classroomName}</span>
                  <h2>{selected.title}</h2>
                </div>
              </div>
              {selected.kind === 'NOTEBOOK_CHECK' ? (
                <NotebookWork key={selected.id} readOnly={historyScope} activity={selected} />
              ) : (
                <ExerciseWork key={selected.id} activity={toExercise(selected)!} readOnly={historyScope} />
              )}
            </section>
          ) : (
            <section className="activity-list-page" aria-label="Danh sách bài được giao">
              <div className="activity-list-heading">
                <h2>{historyScope ? 'Hoạt động lớp đã học' : 'Hoạt động hiện tại'}</h2>
                <span>{visibleItems.length}</span>
              </div>
              <div className="activity-list-cards">
                {visibleItems.length ? visibleItems.map((item) => {
                  const subject = subjects.find((entry) => entry.id === item.classroom_subject_id)
                  const isSubmitted = Boolean(
                    item.exercise?.submissions.length
                    || (item.kind === 'NOTEBOOK_CHECK' && item.notebookCheck?.periods.some((period) => period.submissions.length))
                  )
                  const statusLabel = isSubmitted ? 'Đã nộp' : item.status === 'CLOSED' ? 'Đã đóng' : 'Đang mở'
                  const Icon = item.kind === 'NOTEBOOK_CHECK' ? BookCheck : item.exercise?.exercise_type === 'QUIZ' ? ClipboardList : ClipboardCheck
                  let visualKind = 'written'
                  if (item.kind === 'NOTEBOOK_CHECK') visualKind = 'notebook'
                  else if (item.exercise?.exercise_type === 'QUIZ') visualKind = 'quiz'
                  const deadlineText = item.kind === 'NOTEBOOK_CHECK'
                    ? item.notebookCheck?.periods[0]
                      ? `Hạn ${formatVietnamDateTime(item.notebookCheck.periods[0].due_at)}`
                      : 'Chưa mở đợt'
                    : item.closes_at
                      ? `Hạn ${formatVietnamDateTime(item.closes_at)}`
                      : 'Không giới hạn hạn'
                  const meta = item.kind === 'NOTEBOOK_CHECK'
                    ? `${activityKind(item)} · ${deadlineText}`
                    : `${activityKind(item)} · ${item.exercise?.questions.length ?? 0} câu · ${deadlineText}`

                  return (
                    <button
                      className="activity-list-card"
                      data-kind={visualKind}
                      type="button"
                      key={item.id}
                      onClick={() => selectActivity(item.id)}
                    >
                      <span className="activity-list-card-icon" aria-hidden="true"><Icon size={21} /></span>
                      <span className="activity-list-card-copy">
                        <strong>{item.title}</strong>
                        <small>{subject?.name} · {meta}</small>
                      </span>
                      <span className={`activity-list-card-status ${isSubmitted ? 'is-done' : item.status === 'CLOSED' ? 'is-closed' : ''}`}>
                        {statusLabel}
                      </span>
                      <ArrowRight aria-hidden="true" className="activity-list-card-arrow" size={18} />
                    </button>
                  )
                }) : (
                  <p className="student-muted">Chưa có hoạt động được công bố trong phạm vi lớp này.</p>
                )}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}
