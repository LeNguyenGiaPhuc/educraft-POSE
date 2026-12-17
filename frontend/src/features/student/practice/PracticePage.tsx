import { StudentSourceLink } from '../sources/StudentSourceDialog'
import { useState, type FormEvent } from 'react'
import { BookOpen, LockKeyhole, Sparkles } from 'lucide-react'
import { useSearchParams } from 'react-router'
import type { StudentPracticeSession, StudentWorkspace } from '../../../lib/api/student'
import { studentApi } from '../../../lib/api/student'
import { useApiData } from '../../../lib/api/useApiData'
import { withPracticeSessionParam } from './practiceGradingState'
import { StudentScenarioControl } from '../ScenarioControl'
import { PracticeHistory } from './PracticeHistory'
import { useStudentScenario, withStudentScenario } from '../useStudentScenario'
import '../student.css'
import './practice.css'
import '../activities/activities.css'

export function PracticePage() {
  const [params, setSearchParams] = useSearchParams()
  const { data: workspace, loading, error } = useApiData<StudentWorkspace>('/student/workspace')
  const { scenario } = useStudentScenario(workspace)
  const [subjectId, setSubjectId] = useState(() => params.get('subject') ?? '')
  const [lessonIds, setLessonIds] = useState<string[]>(() => params.get('lesson') ? [params.get('lesson')!] : [])
  const [exerciseType, setExerciseType] = useState<'QUIZ' | 'WRITTEN'>('QUIZ')
  const [difficulty, setDifficulty] = useState<'BASIC' | 'INTERMEDIATE' | 'ADVANCED'>('INTERMEDIATE')
  const [questionCount, setQuestionCount] = useState(5)
  const [session, setSession] = useState<StudentPracticeSession | null>(null)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)
  const [hasSubmitted, setHasSubmitted] = useState(false)
  const [showConfig, setShowConfig] = useState(false)
  const practiceSessionId = params.get('session')
  const historyView = params.get('view') === 'history' || Boolean(practiceSessionId)
  const hasActiveSession = Boolean(session)
  const difficultyLabels: Record<'BASIC' | 'INTERMEDIATE' | 'ADVANCED', string> = {
    BASIC: 'Cơ bản',
    INTERMEDIATE: 'Vừa',
    ADVANCED: 'Nâng cao',
  }

  if (loading) return <div className="page-content student-page"><p role="status">Đang tải học liệu…</p></div>
  if (error) return <div className="page-content student-page"><section className="panel student-empty" role="alert"><h2>Không tải được môn học</h2><p>{error}</p></section></div>
  if (!workspace) return null

  const currentSubjects = workspace.current?.subjects ?? []
  const subject = currentSubjects.find((item) => item.id === subjectId) ?? currentSubjects[0]
  const lessons = subject?.lessons.filter((lesson) => lesson.materials.some((material) => material.versions.some((version) => version.processingStatus === 'PROCESSED'))) ?? []
  const selectedLessons = lessons.filter((lesson) => lessonIds.includes(lesson.id))
  const validCount = Number.isInteger(questionCount) && questionCount >= 1 && questionCount <= 20

  async function createSession() {
    if (!subject || selectedLessons.length === 0 || !validCount) return
    setSending(true)
    setMessage('')
    try {
      const created = await studentApi.createPracticeSession({ classroomSubjectId: subject.id, lessonIds: selectedLessons.map((lesson) => lesson.id), exerciseType, difficulty, questionCount })
      setSession(created)
      setAnswers({})
      setHasSubmitted(false)
      setShowConfig(false)
      const next = withPracticeSessionParam(params, null)
      next.delete('view')
      setSearchParams(next)
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Không thể tạo bài tự ôn.')
    } finally {
      setSending(false)
    }
  }

  function startNewPractice() {
    setSession(null)
    setAnswers({})
    setHasSubmitted(false)
    setMessage('')
    setShowConfig(true)
    setSearchParams(withPracticeSessionParam(params, null))
  }

  async function submitAnswers(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!session) return
    if (session.questions.some((question) => !answers[question.id]?.trim())) {
      setMessage('Trả lời tất cả câu hỏi trước khi nộp bài tự ôn.')
      return
    }
    setSending(true)
    setMessage('')
    try {
      const result = await studentApi.submitPracticeSession(session.id, session.questions.map((question) => ({ questionId: question.id, answer: answers[question.id].trim() })))
      setHasSubmitted(true)
      setMessage('')
      const next = withPracticeSessionParam(params, result.id)
      next.set('view', 'history')
      if (subject) next.set('subject', subject.id)
      setSearchParams(next)
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Không thể nộp câu trả lời.')
    } finally {
      setSending(false)
    }
  }

  function setView(history: boolean) {
    if (!history && hasSubmitted) {
      setSession(null)
      setAnswers({})
      setHasSubmitted(false)
      setMessage('')
      setShowConfig(true)
    }
    const next = withPracticeSessionParam(params, null)
    if (history) next.set('view', 'history')
    else { next.delete('view'); next.delete('from'); next.delete('returnSubject'); next.delete('returnClass') }
    setSearchParams(next)
  }
  function setScope(nextScope: 'current' | 'unassigned' | 'history-only') {
    const next = withStudentScenario(params, nextScope)
    next.delete('session')
    if (nextScope === 'history-only') next.set('view', 'history')
    setSearchParams(next)
  }

  return <div className="page-content student-page practice-page">
    <header className="page-heading student-studio-hero student-studio-hero--page"><div><h1>Luyện tập độc lập</h1><p>Tự chọn bài học đã xử lý để luyện trắc nghiệm hoặc tự luận kèm nguồn trích dẫn.</p></div></header>
    <StudentScenarioControl workspace={workspace} scenario={scenario} onScenarioChange={setScope} />
    <div className="activity-tabs" role="tablist" aria-label="Nội dung tự ôn">
      <button type="button" role="tab" aria-selected={!historyView} onClick={() => setView(false)}>Tạo bài tự ôn</button>
      <button type="button" role="tab" aria-selected={historyView} onClick={() => setView(true)}>Lịch sử tự ôn</button>
    </div>
    {historyView ? <PracticeHistory workspace={workspace} historyScope={scenario === 'history-only'} /> : scenario !== 'current'  || !workspace.current ? <section className="panel student-empty"><LockKeyhole size={30} /><h2>Chưa thể tạo bài tự ôn</h2><p>{scenario === 'history-only' ? 'Lớp đã học chỉ cho phép xem lại.' : 'Em chưa được phân vào lớp hiện tại.'}</p></section> : <>
      {hasActiveSession && <section className="panel practice-active-summary" aria-label="Tóm tắt bài tự ôn">
        <div className="practice-summary-pills">
          <strong>{subject?.name ?? 'Bài tự ôn'}</strong>
          <span>{session?.questions.length ?? questionCount} câu</span>
          <span>{(session?.exercise_type ?? exerciseType) === 'QUIZ' ? 'Trắc nghiệm' : 'Tự luận ngắn'}</span>
          <span>{difficultyLabels[(session?.difficulty ?? difficulty) as keyof typeof difficultyLabels] ?? difficultyLabels[difficulty]}</span>
        </div>
        <div className="practice-summary-actions">
          <button type="button" className="student-secondary-action" onClick={() => setShowConfig((value) => !value)}>
            {showConfig ? 'Thu gọn lựa chọn' : 'Đổi nội dung'}
          </button>
          <button type="button" className="student-action secondary" onClick={startNewPractice}>
            Tạo bài mới
          </button>
        </div>
      </section>}
      <div className={`practice-layout${hasActiveSession && !showConfig ? ' has-active-session' : ''}`}>
        {(!hasActiveSession || showConfig) && <section className="panel practice-config" aria-labelledby="practice-config-title"><h2 id="practice-config-title">Chọn nội dung tự ôn</h2>
          <label className="student-field">Môn học<select value={subject?.id ?? ''} onChange={(event) => { setSubjectId(event.target.value); setLessonIds([]); setSession(null) }}>{currentSubjects.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
          {!subject || lessons.length === 0 ? <p className="student-notice">Môn này chưa có bài học chứa học liệu đã công bố và xử lý thành công.</p> : <fieldset className="practice-lessons"><legend>Chọn bài học làm nguồn</legend>{lessons.map((lesson) => <label key={lesson.id} className="practice-lesson"><input type="checkbox" checked={lessonIds.includes(lesson.id)} disabled={Boolean(session)} onChange={(event) => setLessonIds((previous) => event.target.checked ? [...previous, lesson.id] : previous.filter((id) => id !== lesson.id))} /><span><strong>{lesson.title}</strong><small>{lesson.materials.filter((material) => material.versions.some((version) => version.processingStatus === 'PROCESSED')).length} học liệu đã xử lý</small></span></label>)}</fieldset>}
          <div className="practice-options"><label className="student-field">Loại câu hỏi<select value={exerciseType} disabled={Boolean(session)} onChange={(event) => setExerciseType(event.target.value as 'QUIZ' | 'WRITTEN')}><option value="QUIZ">Trắc nghiệm</option><option value="WRITTEN">Tự luận ngắn</option></select></label><label className="student-field">Số câu hỏi (1–20)<input type="number" min="1" max="20" step="1" value={questionCount} disabled={Boolean(session)} onChange={(event) => { const next = event.currentTarget.valueAsNumber; setQuestionCount(Number.isFinite(next) ? next : 0) }} /></label><label className="student-field">Độ khó<select value={difficulty} disabled={Boolean(session)} onChange={(event) => setDifficulty(event.target.value as typeof difficulty)}><option value="BASIC">Cơ bản</option><option value="INTERMEDIATE">Vừa</option><option value="ADVANCED">Nâng cao</option></select></label></div>
          {!validCount && <p className="student-field-error" role="alert">Số câu hỏi phải từ 1 đến 20.</p>}<button type="button" className="student-action" onClick={createSession} disabled={sending || Boolean(session) || !selectedLessons.length || !validCount}>{sending ? 'Đang tạo bài…' : 'Bắt đầu tự ôn'}</button>
        </section>}
        <section className="panel practice-preview" aria-labelledby="practice-preview-title"><div className="student-panel-heading"><h2 id="practice-preview-title">Bài luyện của em</h2><span className="student-badge muted">Riêng tư</span></div>
          {session ? <form onSubmit={submitAnswers}><p>{session.questions.length} câu · {session.exercise_type === 'QUIZ' ? 'Trắc nghiệm' : 'Tự luận ngắn'}</p>{session.questions.map((question, index) => <fieldset className="sa-question" key={question.id} disabled={hasSubmitted || (session.status !== 'PENDING' && Boolean(session.started_at))}><legend>Câu {index + 1}. {question.prompt}</legend>{question.lesson && <small>{question.lesson.title}</small>}{session.exercise_type === 'QUIZ' && Array.isArray(question.options) ? <div className="sa-options">{question.options.filter((option): option is string => typeof option === 'string').map((option) => <label key={option}><input type="radio" name={question.id} checked={answers[question.id] === option} onChange={() => setAnswers((current) => ({ ...current, [question.id]: option }))} />{option}</label>)}</div> : <textarea value={answers[question.id] ?? ''} onChange={(event) => setAnswers((current) => ({ ...current, [question.id]: event.target.value }))} aria-label={`Câu trả lời ${index + 1}`} />}{question.citations.map((citation) => <p key={citation.segment.id}><StudentSourceLink segmentId={citation.segment.id}>Nguồn: {citation.segment.position_label} · {question.lesson.title}</StudentSourceLink></p>)}</fieldset>)}<button className="student-action" type="submit" disabled={sending || hasSubmitted}>{sending ? 'Đang lưu câu trả lời…' : hasSubmitted ? 'Đã nộp bài tự ôn' : 'Nộp bài tự ôn'}</button></form> : <div className="practice-message"><BookOpen aria-hidden="true" size={25} /><h3>{currentSubjects.length ? 'Chọn học liệu để bắt đầu' : 'Lớp hiện tại chưa có môn học'}</h3></div>}
          {message && <p className="student-notice" role="status"><Sparkles size={16} /> {message}</p>}
        </section>
      </div>
    </>}
  </div>
}
