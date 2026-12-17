import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { studentApi, type StudentPracticeHistoryItem, type StudentPracticeHistoryQuery, type StudentWorkspace } from '../../../lib/api/student'
import { formatVietnamDateTime } from '../../../lib/date/format'
import { studentProgressPath } from '../studentNavigation'
import { PracticeGradingResult } from './PracticeGradingResult'
import { usePracticeGrading } from './usePracticeGrading'

const difficultyLabels: Record<string, string> = { BASIC: 'Cơ bản', INTERMEDIATE: 'Vừa', ADVANCED: 'Nâng cao' }
const statusLabels = { PENDING: 'Đang chờ chấm', PROCESSING: 'Đang chấm', GRADED: 'Đã chấm', FAILED: 'Chấm gặp lỗi' }

type HistoryListProps = {
  items: StudentPracticeHistoryItem[]
  loading: boolean
  error: string
  nextCursor: string | null
  openPath: (id: string) => string
  onMore: () => void
  onRetry: () => void
}

export function PracticeHistoryListView({ items, loading, error, nextCursor, openPath, onMore, onRetry }: HistoryListProps) {
  return <section className="panel practice-history" aria-label="Lịch sử tự ôn">
    <div className="student-panel-heading"><h2>Bài tự ôn đã nộp</h2>{(!loading || items.length > 0) && <span>{items.length} bài đang hiển thị</span>}</div>
    {error && <div className="student-notice" role="alert"><p>{error}</p><button type="button" className="student-secondary-action" onClick={onRetry} disabled={loading}>Thử lại</button></div>}
    {loading && items.length === 0 && <p role="status">Đang tải lịch sử tự ôn…</p>}
    {!loading && !error && items.length === 0 && <p>Chưa có bài tự ôn đã nộp trong phạm vi này.</p>}
    <div className="practice-history-list">{items.map((item) => <Link className="practice-history-card" key={item.id} to={openPath(item.id)}>
      <div className="student-panel-heading">
        <span className="student-badge">{item.exerciseType === 'QUIZ' ? 'Trắc nghiệm' : 'Tự luận ngắn'}</span>
        <span className={`student-badge ${item.status === 'FAILED' ? 'warning' : 'muted'}`}>{statusLabels[item.status]}</span>
      </div>
      <strong>{item.subjectName} · {item.classroom.name}</strong>
      <span>{item.lessons.map((lesson) => lesson.title).join(' · ')}</span>
      <small>{formatVietnamDateTime(item.submittedAt)} · {item.questionCount} câu · {difficultyLabels[item.difficulty] ?? item.difficulty}</small>
      {item.status === 'GRADED' && item.totalScore !== null && <strong>{item.totalScore}/{item.maxPoints} điểm</strong>}
      <span className="student-source">Xem bài làm</span>
    </Link>)}</div>
    {nextCursor && !error && <button type="button" className="student-secondary-action" disabled={loading} onClick={onMore}>{loading ? 'Đang tải…' : 'Tải thêm'}</button>}
  </section>
}

function HistoryRows({ query }: { query: StudentPracticeHistoryQuery }) {
  const [params] = useSearchParams()
  const [items, setItems] = useState<StudentPracticeHistoryItem[]>([])
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const requestVersion = useRef(0)
  const inFlight = useRef(false)
  const { scope, subjectId, exerciseType } = query
  const load = useCallback(async (before?: string) => {
    if (inFlight.current) return
    inFlight.current = true
    const version = ++requestVersion.current
    try {
      const page = await studentApi.practiceHistory({ scope, subjectId, exerciseType, before })
      if (version !== requestVersion.current) return
      setItems((previous) => before ? [...previous, ...page.items.filter((item) => !previous.some((old) => old.id === item.id))] : page.items)
      setNextCursor(page.nextCursor)
      setError('')
    } catch (reason) {
      if (version === requestVersion.current) setError(reason instanceof Error ? reason.message : 'Không tải được lịch sử tự ôn.')
    } finally {
      if (version === requestVersion.current) { inFlight.current = false; setLoading(false) }
    }
  }, [scope, subjectId, exerciseType])
  useEffect(() => {
    void load()
    return () => { requestVersion.current += 1; inFlight.current = false }
  }, [load])
  function requestPage(before?: string) {
    if (inFlight.current) return
    setLoading(true)
    setError('')
    void load(before)
  }
  function openPath(id: string) {
    const next = new URLSearchParams(params)
    next.set('view', 'history')
    next.set('session', id)
    return `/student/practice?${next}`
  }
  return <PracticeHistoryListView items={items} loading={loading} error={error} nextCursor={nextCursor} openPath={openPath} onMore={() => requestPage(nextCursor ?? undefined)} onRetry={() => requestPage(items.length ? nextCursor ?? undefined : undefined)} />
}

function SavedPractice({ sessionId, historyScope }: { sessionId: string; historyScope: boolean }) {
  const [params] = useSearchParams()
  const grading = usePracticeGrading(sessionId)
  const back = new URLSearchParams(params)
  back.delete('session')
  back.set('view', 'history')
  return <section className="panel practice-preview">
    <Link className="student-source" to={`/student/practice?${back}`}>Về lịch sử tự ôn</Link>
    {grading.loading && <p role="status">Đang tải bài tự ôn…</p>}
    {grading.error && <p className="student-field-error" role="alert">{grading.error}</p>}
    {grading.session && <>
      <div className="student-panel-heading"><h2>{grading.session.exerciseType === 'QUIZ' ? 'Bài tự ôn trắc nghiệm' : 'Bài tự ôn tự luận ngắn'}</h2><span className="student-badge muted">Riêng tư</span></div>
      <div className="practice-summary-pills">
        <span>{grading.session.exerciseType === 'QUIZ' ? 'Trắc nghiệm' : 'Tự luận ngắn'}</span>
        <span>{grading.session.questionCount} câu</span>
        <span>{difficultyLabels[grading.session.difficulty] ?? grading.session.difficulty}</span>
      </div>
      <p>{grading.session.subjectName} · {grading.session.classroom?.name}{grading.session.submittedAt ? ` · Nộp ${formatVietnamDateTime(grading.session.submittedAt)}` : ''}</p>
      <PracticeGradingResult session={{ ...grading.session, canRetry: !historyScope && grading.session.canRetry }} onRetry={() => void grading.retry()} retrying={grading.retrying} />
    </>}
  </section>
}

export function PracticeHistory({ workspace, historyScope }: { workspace: StudentWorkspace; historyScope: boolean }) {
  const [params, setParams] = useSearchParams()
  const sessionId = params.get('session')
  const memberships = historyScope ? workspace.history : workspace.current ? [workspace.current] : []
  const subjects = memberships.flatMap((membership) => membership.subjects.map((subject) => ({ ...subject, classroomName: membership.classroom.name })))
  const requestedSubject = params.get('subject') ?? ''
  const subjectId = subjects.some((subject) => subject.id === requestedSubject) ? requestedSubject : undefined
  const type = params.get('exerciseType')
  const exerciseType = type === 'QUIZ' || type === 'WRITTEN' ? type : undefined
  function filter(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    next.delete('session')
    setParams(next)
  }
  return <>
    {params.get('from') === 'progress' && <Link className="student-source" to={studentProgressPath(params)}>Về tiến độ học tập</Link>}
    {sessionId ? <SavedPractice key={sessionId} sessionId={sessionId} historyScope={historyScope} /> : <>
      <div className="practice-history-filters">
        <label className="student-field">Môn học<select value={subjectId ?? ''} onChange={(event) => filter('subject', event.target.value)}>
          <option value="">Tất cả môn</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name} · {subject.classroomName}</option>)}
        </select></label>
        <label className="student-field">Loại bài<select value={exerciseType ?? ''} onChange={(event) => filter('exerciseType', event.target.value)}>
          <option value="">Tất cả loại bài</option><option value="QUIZ">Trắc nghiệm</option><option value="WRITTEN">Tự luận ngắn</option>
        </select></label>
      </div>
      <HistoryRows key={`${historyScope}:${subjectId ?? ''}:${exerciseType ?? ''}`} query={{ scope: historyScope ? 'history' : 'current', subjectId, exerciseType }} />
    </>}
  </>
}
