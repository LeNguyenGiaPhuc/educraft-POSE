import { StudentSourceLink } from '../sources/StudentSourceDialog'
import { Link, useSearchParams } from 'react-router'
import { studentProgressPath } from '../studentNavigation'
import { ArrowLeft, BookCheck, FileText } from 'lucide-react'
import type { StudentResults, StudentWorkspace } from '../../../lib/api/student'
import { formatVietnamDateTime } from '../../../lib/date/format'
import { useApiData } from '../../../lib/api/useApiData'
import '../student.css'
import { notebookRefreshDelay } from './notebookRefreshDelay'
import './results.css'

function feedbackLabel(item: StudentResults['notebooks'][number]) {
  if (item.assessment) return item.assessment.evaluator ? 'Đã chốt vở' : 'Kết quả AI'
  return item.processing_status === 'FAILED' ? 'Chưa thể nhận xét' : 'Đang đọc ảnh vở'
}

function notebookBadgeTone(item: StudentResults['notebooks'][number]) {
  if (item.assessment) return ''
  return item.processing_status === 'FAILED' ? 'warning' : 'muted'
}

const criterionStatusLabels: Record<string, string> = {
  RECORDED: 'Đã ghi nhận',
  NEEDS_SUPPLEMENTATION: 'Cần bổ sung',
  UNDETERMINED: 'Chưa xác định',
}

type ResultSelection =
  | { kind: 'EXERCISE'; id: string }
  | { kind: 'NOTEBOOK'; id: string }
  | null

type ResultsPanelProps = {
  historyScope: boolean
  subjectFilter?: string
  workspace: StudentWorkspace
}

export function ResultsPanel({ historyScope, subjectFilter = 'all', workspace }: ResultsPanelProps) {
  const { data, loading, error } = useApiData<StudentResults>('/student/results', notebookRefreshDelay)
  const [params, setParams] = useSearchParams()
  const requested = params.get('result')
  let selected: ResultSelection = null
  if (requested?.startsWith('exercise:')) selected = { kind: 'EXERCISE', id: requested.slice(9) }
  if (requested?.startsWith('notebook:')) selected = { kind: 'NOTEBOOK', id: requested.slice(9) }
  function setSelected(selection: ResultSelection) {
    const next = new URLSearchParams(params)
    if (selection) next.set('result', `${selection.kind.toLowerCase()}:${selection.id}`)
    else next.delete('result')
    setParams(next)
  }
  const returnLink = params.get('from') === 'progress' ? <Link className="student-source" to={studentProgressPath(params)}>Về tiến độ học tập</Link> : null

  if (loading) return <p role="status">Đang tải kết quả…</p>
  if (error) {
    return (
      <section className="panel student-empty" role="alert">
        <h2>Không tải được kết quả</h2>
        <p>{error}</p>
      </section>
    )
  }
  if (!data) return null

  const currentClassIds = new Set(workspace.current ? [workspace.current.classroom.id] : [])
  const historyClassIds = new Set(workspace.history.map((item) => item.classroom.id))
  const inScope = (classroomId: string) =>
    historyScope ? historyClassIds.has(classroomId) : currentClassIds.has(classroomId)
  const memberships = historyScope ? workspace.history : workspace.current ? [workspace.current] : []
  const selectedMembership = memberships.find((membership) =>
    membership.subjects.some((subject) => subject.id === subjectFilter))
  const selectedSubject = selectedMembership?.subjects.find((subject) => subject.id === subjectFilter)

  const exercises = data.exercises.filter((item) => {
    const classroom = item.activity.activity.classroomSubject.classroom
    if (!inScope(classroom.id)) return false
    if (subjectFilter === 'all') return true
    return selectedMembership?.classroom.id === classroom.id
      && item.activity.activity.classroomSubject.subject.name === selectedSubject?.name
  })

  const notebooks = data.notebooks.filter((item) => {
    const classroom = item.period.activity.activity.classroomSubject.classroom
    if (!inScope(classroom.id)) return false
    if (subjectFilter === 'all') return true
    return selectedMembership?.classroom.id === classroom.id
      && item.period.activity.activity.classroomSubject.subject.name === selectedSubject?.name
  })

  const activeSelection = (() => {
    if (selected?.kind === 'EXERCISE') {
      const found = exercises.find((item) => item.id === selected.id)
      if (found) return { kind: 'EXERCISE' as const, item: found }
    }
    if (selected?.kind === 'NOTEBOOK') {
      const found = notebooks.find((item) => item.id === selected.id)
      if (found) return { kind: 'NOTEBOOK' as const, item: found }
    }
    if (requested !== null) return null
    if (exercises[0]) return { kind: 'EXERCISE' as const, item: exercises[0] }
    if (notebooks[0]) return { kind: 'NOTEBOOK' as const, item: notebooks[0] }
    return null
  })()

  if (requested !== null && !activeSelection) return <section className="panel student-empty" role="alert">
    {returnLink}<h2>Không tìm thấy kết quả trong phạm vi này</h2>
    <button type="button" className="student-secondary-action" onClick={() => setSelected(null)}>Về danh sách kết quả</button>
  </section>

  if (exercises.length + notebooks.length === 0) {
    return (
      <section className="panel student-empty">
        <BookCheck size={30} aria-hidden="true" />
        {returnLink}<h2>Chưa có kết quả để xem</h2>
        <p>Kết quả bài tập đã chấm và phản hồi kiểm tra vở sẽ xuất hiện tại đây.</p>
      </section>
    )
  }

  return (
    <>{returnLink}<div className="results-master-detail">
      <section className={`panel results-list-panel ${selected ? 'has-mobile-selection' : ''}`} aria-label="Danh sách kết quả">
        <div className="activity-list-heading">
          <h2>Kết quả đã ghi nhận</h2>
          <span>{exercises.length + notebooks.length}</span>
        </div>

        <div className="results-list-items">
          {exercises.map((result) => {
            const activity = result.activity.activity
            const graded = result.grading_status === 'GRADED'
            const total = graded
              ? result.answers.reduce(
                  (sum, answer) => ({
                    earned: sum.earned + Number(answer.earned_points ?? 0),
                    maximum: sum.maximum + Number(answer.question.max_points),
                  }),
                  { earned: 0, maximum: 0 }
                )
              : null
            const isActive = activeSelection?.kind === 'EXERCISE' && activeSelection.item.id === result.id

            return (
              <button
                type="button"
                key={result.id}
                className={`results-list-card ${isActive ? 'is-selected' : ''}`}
                onClick={() => setSelected({ kind: 'EXERCISE', id: result.id })}
              >
                <span className="results-list-copy">
                  <strong>{activity.title}</strong>
                  <small>Bài tập · {activity.classroomSubject.subject.name}</small>
                  <small>Nộp {formatVietnamDateTime(result.submitted_at)}</small>
                </span>
                <span className={`student-badge ${graded ? '' : result.grading_status === 'FAILED' ? 'warning' : 'muted'}`}>
                  {total ? `${total.earned}/${total.maximum}` : result.grading_status === 'FAILED' ? 'Chấm lỗi' : 'Đang chấm'}
                </span>
              </button>
            )
          })}

          {notebooks.map((submission) => {
            const activity = submission.period.activity.activity
            const assessment = submission.assessment
            const isActive = activeSelection?.kind === 'NOTEBOOK' && activeSelection.item.id === submission.id

            return (
              <button
                type="button"
                key={submission.id}
                className={`results-list-card is-notebook ${isActive ? 'is-selected' : ''}`}
                onClick={() => setSelected({ kind: 'NOTEBOOK', id: submission.id })}
              >
                <span className="results-list-copy">
                  <strong>{activity.title}</strong>
                  <small>Kiểm tra vở · {activity.classroomSubject.subject.name}</small>
                  {assessment && <small>{formatVietnamDateTime(assessment.reviewed_at)}</small>}
                </span>
                <span className={`student-badge ${notebookBadgeTone(submission)}`}>{feedbackLabel(submission)}</span>
              </button>
            )
          })}
        </div>
      </section>

      <section className={`results-detail-panel ${selected ? 'is-open-mobile' : ''}`} aria-live="polite" aria-label="Chi tiết kết quả">
        {selected && (
          <button type="button" className="activity-back-button results-mobile-back" onClick={() => setSelected(null)}>
            <ArrowLeft size={16} aria-hidden="true" /> Về danh sách kết quả
          </button>
        )}

        {activeSelection?.kind === 'EXERCISE' && (() => {
          const result = activeSelection.item
          const activity = result.activity.activity
          const subject = activity.classroomSubject.subject
          const classroom = activity.classroomSubject.classroom
          const graded = result.grading_status === 'GRADED'
          const total = graded
            ? result.answers.reduce(
                (sum, answer) => ({
                  earned: sum.earned + Number(answer.earned_points ?? 0),
                  maximum: sum.maximum + Number(answer.question.max_points),
                }),
                { earned: 0, maximum: 0 }
              )
            : null

          return (
            <article key={result.id} className="panel result-card">
              <div className="student-panel-heading">
                <div>
                  <span className={`student-badge ${graded ? '' : result.grading_status === 'FAILED' ? 'warning' : 'muted'}`}>
                    {graded ? 'Đã chấm' : result.grading_status === 'FAILED' ? 'Chấm gặp lỗi' : 'Đang chờ chấm'}
                  </span>
                  <h3>{activity.title}</h3>
                  <p>{subject.name} · {classroom.name} · Nộp {formatVietnamDateTime(result.submitted_at)}</p>
                </div>
                {total !== null && (
                  <div className="result-score">
                    <strong>{total.earned}/{total.maximum}</strong>
                    <span>Điểm bài tập</span>
                  </div>
                )}
              </div>

              {!graded && (
                <p className="student-notice">Bài làm đã được lưu. Điểm và nhận xét sẽ hiển thị sau khi chấm xong.</p>
              )}

              <ol className="result-answers">
                {result.answers.map((answer, index) => (
                  <li key={answer.question_id}>
                    <div className="result-question-heading">
                      <span className="result-question-number">{String(index + 1).padStart(2, '0')}</span>
                      <h4>{answer.question.prompt}</h4>
                      {graded && <strong className="result-answer-mark">{Number(answer.earned_points)}/{Number(answer.question.max_points)} điểm</strong>}
                    </div>
                    <div className="result-answer-content">
                      <div className="result-submitted-answer"><span>Câu trả lời của em</span><p>{answer.answer}</p></div>
                      {graded && answer.explanation && <div className="result-feedback"><span>Nhận xét</span><p>{answer.explanation}</p></div>}
                    </div>
                    {graded && (
                      <>
                        {answer.question.citations.map((citation) => (
                          <aside key={citation.segment.id} className="result-source">
                            <FileText size={16} aria-hidden="true" />
                            <div>
                              <strong>Nguồn đối chiếu · {answer.question.lesson.title}</strong>
                              <p>{citation.segment.materialVersion.file_name ?? citation.segment.materialVersion.material.file_name} · phiên bản {citation.segment.materialVersion.version_no} · {citation.segment.position_label}</p>
                              <StudentSourceLink segmentId={citation.segment.id}>
                                Mở nguồn
                              </StudentSourceLink>
                            </div>
                          </aside>
                        ))}
                      </>
                    )}
                  </li>
                ))}
              </ol>
            </article>
          )
        })()}

        {activeSelection?.kind === 'NOTEBOOK' && (() => {
          const submission = activeSelection.item
          const activity = submission.period.activity.activity
          const assessment = submission.assessment

          return (
            <article key={submission.id} className="panel result-card result-card--notebook">
              <div className="student-panel-heading">
                <div>
                  <span className={`student-badge ${notebookBadgeTone(submission)}`}>{assessment?.evaluator ? 'Giáo viên đã chốt' : feedbackLabel(submission)}</span>
                  <h3>{activity.title}</h3>
                  <p>{activity.classroomSubject.subject.name} · {activity.classroomSubject.classroom.name}{assessment && ` · ${formatVietnamDateTime(assessment.reviewed_at)}`}</p>
                </div>
                <BookCheck size={24} aria-hidden="true" />
              </div>

              {!assessment && (
                <p className={`result-notebook-notice ${notebookBadgeTone(submission)}`} role="status">
                  {submission.processing_status === 'FAILED'
                    ? 'Lần này hệ thống chưa đọc được ảnh vở của em. Em có thể nhờ thầy cô thử lại nhé.'
                    : 'Hệ thống đang xem ảnh vở của em. Nhận xét sẽ tự hiện khi đã sẵn sàng.'}
                </p>
              )}
              {assessment && <dl className="result-criteria">
                {assessment.results.map((item, index) => (
                  <div key={item.criterion.id}>
                    <dt><span className="result-question-number">{String(index + 1).padStart(2, '0')}</span>{item.criterion.content}</dt>
                    <dd>
                      <span className={`student-badge ${item.status === 'RECORDED' ? '' : item.status === 'NEEDS_SUPPLEMENTATION' ? 'warning' : 'muted'}`}>
                        {criterionStatusLabels[item.status] ?? 'Chưa xác định'}
                      </span>
                      {item.note && <p>{item.note}</p>}
                      {item.evidence && <p>Bằng chứng: {item.evidence}</p>}
                    </dd>
                  </div>
                ))}
              </dl>}

              {assessment?.evaluator && <div className="result-teacher">
                <strong>Giáo viên đánh giá: {assessment.evaluator.full_name}</strong>
                {assessment.teacher_comment && <p>{assessment.teacher_comment}</p>}
              </div>}
            </article>
          )
        })()}
      </section>
    </div></>
  )
}

export function ResultsPage() {
  const { data: workspace, loading, error } = useApiData<StudentWorkspace>('/student/workspace')
  if (loading) return <div className="page-content student-page"><p role="status">Đang tải kết quả…</p></div>
  if (error) return <div className="page-content student-page"><section className="panel student-empty" role="alert"><h2>Không tải được kết quả</h2><p>{error}</p></section></div>
  if (!workspace) return null

  return (
    <div className="page-content student-page result-page">
      <ResultsPanel historyScope={false} workspace={workspace} />
    </div>
  )
}
