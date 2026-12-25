import { useEffect } from 'react'
import { Link, useSearchParams } from 'react-router'
import type { StudentProfile, StudentResults, StudentWorkspace } from '../../../lib/api/student'
import { useApiData } from '../../../lib/api/useApiData'
import { formatVietnamDateTime } from '../../../lib/date/format'
import { StudentScenarioControl } from '../ScenarioControl'
import { studentAssignedResultPath, studentNotebookResultPath, studentPracticeHistoryPath } from '../studentNavigation'
import { filterProfileNotebooks, filterProfilePoints, paginateProgress, profileExerciseType, readProgressFilters } from './profileHelpers'
import { notebookRefreshDelay } from '../results/notebookRefreshDelay'
import { summarizeLearning } from './profileSummary'
import { ProgressChart, type ProgressChartEntry } from './ProgressChart'
import '../student.css'
import './profile.css'

const tabs = [{ id: 'assigned', label: 'Bài tập' }, { id: 'practice', label: 'Luyện tập' }, { id: 'notebooks', label: 'Nhận xét vở' }] as const
const secondaryKeys = ['type', 'lesson', 'activity', 'range', 'start', 'end', 'page']

export function ProfilePage() {
  const { data: workspace, loading: workspaceLoading, error: workspaceError } = useApiData<StudentWorkspace>('/student/workspace')
  const { data, loading, error } = useApiData<StudentProfile>('/student/profile')
  const { data: results, loading: resultsLoading, error: resultsError } = useApiData<StudentResults>('/student/results', notebookRefreshDelay)
  const [params, setParams] = useSearchParams()
  const history = params.get('class') === 'history' || (!workspace?.current && Boolean(workspace?.history.length))
  const memberships = history ? workspace?.history ?? [] : workspace?.current ? [workspace.current] : []
  const subjects = memberships.flatMap(membership => membership.subjects.map(subject => ({
    ...subject, classroomName: membership.classroom.name, academicYear: membership.classroom.academicYear,
  })))
  const subject = subjects.find(item => item.id === params.get('subject')) ?? subjects[0]
  const filters = readProgressFilters(params)
  const stream = filters.tab === 'practice' ? 'SELF_PRACTICE' : 'ASSIGNED'
  const subjectPoints = (data?.points ?? []).filter(point => point.classroom_subject_id === subject?.id && point.stream === stream)
  const lessons = new Map<string, string>()
  for (const point of subjectPoints) lessons.set(point.lesson_id, point.lesson.title)
  if (!lessons.has(filters.lesson)) filters.lesson = 'all'
  const activities = new Map<string, string>()
  for (const notebook of results?.notebooks ?? []) {
    const activity = notebook.period.activity
    if (notebook.assessment && activity.activity.classroom_subject_id === subject?.id) activities.set(activity.activity_id, activity.activity.title)
  }
  if (!activities.has(filters.activity)) filters.activity = 'all'
  const filteredPoints = filterProfilePoints(data?.points ?? [], subject?.id ?? '', filters)
  const filteredNotebooks = filterProfileNotebooks(results?.notebooks ?? [], subject?.id ?? '', filters)
  const pointPage = paginateProgress(filteredPoints, filters.page)
  const notebookPage = paginateProgress(filteredNotebooks, filters.page)
  const page = filters.tab === 'notebooks' ? notebookPage : pointPage

  // Normalize progress values without removing unrelated state such as the source dialog.
  const canonical = new URLSearchParams(params)
  for (const key of [...secondaryKeys, 'tab', 'subject', 'class', 'scenario']) canonical.delete(key)
  if (history) canonical.set('class', 'history')
  if (subject) canonical.set('subject', subject.id)
  if (filters.tab !== 'assigned') canonical.set('tab', filters.tab)
  if (filters.tab !== 'notebooks') {
    if (filters.type !== 'all') canonical.set('type', filters.type)
    if (filters.lesson !== 'all') canonical.set('lesson', filters.lesson)
  } else if (filters.activity !== 'all') canonical.set('activity', filters.activity)
  if (filters.range !== 'all') canonical.set('range', filters.range)
  if (filters.range === 'custom') {
    if (filters.start) canonical.set('start', filters.start)
    if (filters.end) canonical.set('end', filters.end)
  }
  if (page.page > 1) canonical.set('page', String(page.page))
  const canonicalQuery = canonical.toString()
  const ready = Boolean(workspace && data && !workspaceLoading && !loading && !resultsLoading && !resultsError)
  useEffect(() => {
    if (ready && params.toString() !== canonicalQuery) setParams(new URLSearchParams(canonicalQuery), { replace: true })
  }, [canonicalQuery, params, ready, setParams])

  function changeFilter(key: string, value: string) {
    const next = new URLSearchParams(canonicalQuery)
    next.delete('page')
    if (key === 'subject' || key === 'class') for (const name of secondaryKeys) next.delete(name)
    if (key === 'tab') for (const name of ['type', 'lesson', 'activity']) next.delete(name)
    if (value === 'all' || value === 'current' || value === '') next.delete(key)
    else next.set(key, value)
    setParams(next)
  }
  function changePage(value: number) {
    const next = new URLSearchParams(canonicalQuery)
    next.set('page', String(value))
    setParams(next)
  }
  function clearFilters() {
    const next = new URLSearchParams(canonicalQuery)
    for (const key of secondaryKeys) next.delete(key)
    setParams(next)
  }
  const scope = { subjectId: subject?.id, history, progressParams: canonical }
  const entries: ProgressChartEntry[] = filteredPoints.map(point => {
    let reviewPath: string | undefined
    if (point.stream === 'SELF_PRACTICE' && point.self_practice_session_id) reviewPath = studentPracticeHistoryPath({ ...scope, sessionId: point.self_practice_session_id })
    if (point.stream === 'ASSIGNED' && point.exercise_submission_id) reviewPath = studentAssignedResultPath({ ...scope, submissionId: point.exercise_submission_id })
    const earnedPoints = Number(point.earned_points)
    const maxPoints = Number(point.max_points)
    let typeLabel = 'Chưa có loại bài'
    if (profileExerciseType(point) === 'QUIZ') typeLabel = 'Trắc nghiệm'
    if (profileExerciseType(point) === 'WRITTEN') typeLabel = 'Tự luận ngắn'
    return { id: point.id, lessonTitle: point.lesson.title, title: point.exerciseSubmission?.activity.activity.title ?? 'Phiên luyện tập', occurredAt: point.occurred_at,
      earnedPoints, maxPoints, scorePercent: maxPoints > 0 ? Math.max(0, Math.min(100, earnedPoints / maxPoints * 100)) : 0, typeLabel, reviewPath }
  })
  const entryPage = paginateProgress(entries, pointPage.page)
  const summary = summarizeLearning(data?.points ?? [], data?.progress ?? [], results?.notebooks ?? [], subjects, history)

  if (workspaceLoading || loading) return <div className="page-content student-page"><p role="status">Đang tải tiến độ…</p></div>
  if (workspaceError || error) return <div className="page-content student-page"><section className="panel student-empty" role="alert"><h2>Không tải được tiến độ</h2><p>{workspaceError || error}</p></section></div>
  if (!workspace || !data) return null

  return <div className="page-content student-page profile-page">
    <header className="page-heading student-studio-hero student-studio-hero--page"><div><h1>Tiến độ theo môn</h1><p>Xem lại kết quả và chọn phần em muốn cải thiện.</p></div></header>
    <div className="profile-scope-controls">
      <StudentScenarioControl workspace={workspace} scenario={history ? 'history-only' : workspace.current ? 'current' : 'unassigned'} onScenarioChange={value => changeFilter('class', value === 'history-only' ? 'history' : 'current')} />
      {subject && <label className="student-scenario">Môn học<select value={subject.id} title={`${subject.name} · ${subject.classroomName}${history ? ` · ${subject.academicYear}` : ''}`} onChange={event => changeFilter('subject', event.target.value)}>
        {subjects.map(item => <option key={item.id} value={item.id}>{item.name} · {item.classroomName}{history ? ` · ${item.academicYear}` : ''}</option>)}
      </select></label>}
    </div>
    {!subject ? <section className="panel student-empty"><h2>Chưa có lớp để hiển thị tiến độ</h2><p>Tiến độ theo môn sẽ xuất hiện sau khi em được xếp lớp.</p></section> : <>
      <section className="panel profile-learning-summary" aria-label="Nhận xét chung">
        <h2>Nhận xét chung</h2>
        {resultsLoading ? <p role="status">Đang tải nhận xét chung…</p> : resultsError || !results ? <p role="alert">Chưa thể nhận xét đầy đủ. Không tải được nhận xét vở; em hãy tải lại trang.</p> : <>
          <p>{summary.text}</p>
          {(summary.assignedAverage !== null || summary.practiceAverage !== null) && <div className="student-muted profile-summary-averages">
            <span>Trung bình quy đổi từng bài</span>
            <div className="profile-summary-values">
              {summary.assignedAverage !== null && <span>Bài tập {summary.assignedAverage.toFixed(1)}% ({summary.assignedCount} bài)</span>}
              {summary.practiceAverage !== null && <span>Luyện tập {summary.practiceAverage.toFixed(1)}% ({summary.practiceCount} phiên)</span>}
            </div>
            <small>Tham khảo, không phải điểm trung bình chính thức.</small>
          </div>}
        </>}
      </section>
      <section className="panel profile-details" aria-label="Chi tiết tiến độ">
        <nav className="profile-tabs" aria-label="Nội dung tiến độ">{tabs.map(tab => <button key={tab.id} type="button" aria-pressed={filters.tab === tab.id} onClick={() => changeFilter('tab', tab.id)}>{tab.label}</button>)}</nav>
        <div className="profile-filters">
          <label className="student-field">{filters.tab === 'notebooks' ? 'Thời gian đánh giá vở' : 'Thời gian làm bài'}<select value={filters.range} onChange={event => changeFilter('range', event.target.value)}><option value="all">Tất cả thời gian</option><option value="7">7 ngày gần đây</option><option value="30">30 ngày gần đây</option><option value="custom">Tùy chọn ngày</option></select></label>
          {filters.tab === 'notebooks' ? <label className="student-field">Chọn hoạt động<select value={filters.activity} onChange={event => changeFilter('activity', event.target.value)}><option value="all">Tất cả hoạt động</option>{[...activities].map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select></label> : <>
            <label className="student-field">Loại bài<select value={filters.type} onChange={event => changeFilter('type', event.target.value)}><option value="all">Tất cả loại bài</option><option value="QUIZ">Trắc nghiệm</option><option value="WRITTEN">Tự luận ngắn</option></select></label>
            <label className="student-field">Bài học<select value={filters.lesson} onChange={event => changeFilter('lesson', event.target.value)}><option value="all">Tất cả bài học</option>{[...lessons].map(([id, title]) => <option key={id} value={id}>{title}</option>)}</select></label>
          </>}
          {filters.range === 'custom' && <>
            <label className="student-field">Từ ngày<input type="date" value={filters.start} aria-invalid={Boolean(filters.error)} aria-describedby={filters.error ? 'profile-date-error' : undefined} onChange={event => changeFilter('start', event.target.value)} /></label>
            <label className="student-field">Đến ngày<input type="date" value={filters.end} aria-invalid={Boolean(filters.error)} aria-describedby={filters.error ? 'profile-date-error' : undefined} onChange={event => changeFilter('end', event.target.value)} /></label>
          </>}
          <button className="profile-clear" type="button" onClick={clearFilters}>Xóa bộ lọc phụ</button>
        </div>
        {filters.error && <p id="profile-date-error" role="alert" className="student-error">{filters.error}</p>}
        <div className="profile-section-title"><h2>{tabs.find(tab => tab.id === filters.tab)?.label} · {subject.name}</h2>
          {filters.tab === 'practice' && <Link className="student-source" to={studentPracticeHistoryPath(scope)}>Xem lịch sử luyện tập</Link>}
        </div>
        {history && <p className="student-muted">Dữ liệu lớp đã học · chỉ xem.</p>}
        {filters.tab === 'notebooks' ? <>
          <p className="student-muted">Kết quả theo tiêu chí; không tính vào điểm học tập.</p>
          {resultsLoading ? <p role="status">Đang tải nhận xét vở…</p> : resultsError || !results ? <p role="alert">{resultsError || 'Không tải được nhận xét vở.'}</p> : <>
            {notebookPage.items.length === 0 && !filters.error && <p className="profile-empty">Chưa có nhận xét vở nào phù hợp bộ lọc.</p>}
            <ul className="profile-results">{notebookPage.items.map(item => <li key={item.id} className="profile-result-row">
              <div><strong>{item.period.activity.activity.title} · Đợt {item.period.period_no}</strong><small>{item.assessment?.evaluator ? 'Giáo viên' : 'AI'} · {formatVietnamDateTime(item.assessment?.reviewed_at)}</small>
                <div className="profile-notebook-counts">{[{ id: 'RECORDED', label: 'Đã ghi nhận' }, { id: 'NEEDS_SUPPLEMENTATION', label: 'Cần bổ sung' }, { id: 'UNDETERMINED', label: 'Chưa xác định' }].map(status => <span key={status.id}>{status.label}: {item.assessment?.results.filter(row => row.status === status.id).length ?? 0}</span>)}</div>
                {item.assessment?.teacher_comment && <p>{item.assessment.teacher_comment}</p>}
              </div><Link className="student-source" to={studentNotebookResultPath({ ...scope, submissionId: item.id })}>Xem kết quả</Link>
            </li>)}</ul>
          </>}
        </> : <>
          {entries.length > 0 && !filters.error && <ProgressChart key={`${subject.id}:${filters.tab}:${filters.lesson}:${filters.type}:${filters.range}:${filters.start}:${filters.end}`} entries={entries} />}
          {entryPage.items.length === 0 && !filters.error && <p className="profile-empty">Chưa có kết quả đã chấm phù hợp bộ lọc.</p>}
          <ul className="profile-results">{entryPage.items.map(entry => <li key={entry.id} className="profile-result-row">
            <div><strong>{entry.title}</strong><span>{entry.lessonTitle}</span><small>{entry.typeLabel} · {formatVietnamDateTime(entry.occurredAt)}</small></div>
            <div className="profile-row-score"><strong>{entry.earnedPoints}/{entry.maxPoints} <small>· {entry.scorePercent.toFixed(1)}%</small></strong>{entry.reviewPath && <Link className="student-source" to={entry.reviewPath}>Xem bài</Link>}</div>
          </li>)}</ul>
        </>}
        {(!resultsLoading || filters.tab !== 'notebooks') && !filters.error && !(filters.tab === 'notebooks' && resultsError) && <div className="profile-pagination" aria-label="Phân trang kết quả">
          <span>{filters.tab === 'notebooks' ? filteredNotebooks.length : entries.length} kết quả · Trang {page.page}/{page.pages}</span><div><button type="button" disabled={page.page <= 1} onClick={() => changePage(page.page - 1)}>Trang trước</button><button type="button" disabled={page.page >= page.pages} onClick={() => changePage(page.page + 1)}>Trang sau</button></div>
        </div>}
      </section>
    </>}
  </div>
}
