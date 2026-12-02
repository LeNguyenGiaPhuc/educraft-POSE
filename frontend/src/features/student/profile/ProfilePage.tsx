import { useState } from 'react'
import { BookCheck, BookOpen, ClipboardCheck, Sparkles } from 'lucide-react'
import { Link } from 'react-router'
import type { StudentProfile, StudentResults, StudentWorkspace } from '../../../lib/api/student'
import { useApiData } from '../../../lib/api/useApiData'
import { formatVietnamDate } from '../../../lib/date/format'
import { StudentScenarioControl } from '../ScenarioControl'
import { useStudentScenario } from '../useStudentScenario'
import { buildTrendChartPoints, countPointsByStream, summarizeSubjectNotebooks, type ProfilePointEntry } from './profileHelpers'
import '../student.css'
import './profile.css'

export function ProfilePage() {
  const { data: workspace, loading: workspaceLoading, error: workspaceError } = useApiData<StudentWorkspace>('/student/workspace')
  const { scenario, setScenario } = useStudentScenario(workspace)
  const { data, loading, error } = useApiData<StudentProfile>('/student/profile')
  const { data: results } = useApiData<StudentResults>('/student/results')
  const [subjectFilter, setSubjectFilter] = useState('all')

  const memberships = scenario === 'history-only' ? workspace?.history ?? [] : workspace?.current ? [workspace.current] : []
  const allowedSubjectIds = new Set(memberships.flatMap((membership) => membership.subjects.map((subject) => subject.id)))
  const points = (data?.points ?? []).filter((point) => allowedSubjectIds.has(point.classroom_subject_id))

  if (workspaceLoading || loading) return <div className="page-content student-page"><p role="status">Đang tải tiến độ…</p></div>
  if (workspaceError || error) return <div className="page-content student-page"><section className="panel student-empty" role="alert"><h2>Không tải được tiến độ</h2><p>{workspaceError || error}</p></section></div>
  if (!workspace || !data) return null

  const subjects = memberships.flatMap((membership) =>
    membership.subjects.map((subject) => ({
      ...subject,
      classroomId: membership.classroom.id,
      classroomName: membership.classroom.name,
      historical: membership.leftAt !== null || membership.classroom.status === 'ARCHIVED',
    })),
  )

  const visibleSubjects = subjectFilter === 'all' ? subjects : subjects.filter((item) => item.id === subjectFilter)
  const visibleSubjectIds = new Set(visibleSubjects.map((subject) => subject.id))
  const { assigned: assignedTotal, selfPractice: selfPracticeTotal } = countPointsByStream(points, visibleSubjectIds)
  const visibleNotebookTotal = visibleSubjects.reduce(
    (sum, subject) => sum + summarizeSubjectNotebooks(results?.notebooks, subject.classroomId, subject.name).count,
    0,
  )

  return (
    <div className="page-content student-page profile-page">
      <header className="page-heading student-studio-hero student-studio-hero--page">
        <div>
          <h1>Tiến độ theo môn</h1>
          <p>Theo dõi kết quả bài được giao, tự ôn tập và nhận xét kiểm tra vở.</p>
        </div>
      </header>
      <StudentScenarioControl workspace={workspace} scenario={scenario} onScenarioChange={setScenario} />
      {scenario === 'history-only' && <p className="student-notice">Đang xem dữ liệu lớp đã học ở chế độ chỉ đọc.</p>}

      {subjects.length === 0 ? (
        <section className="panel student-empty">
          <BookOpen size={28} />
          <h2>Chưa có lớp để hiển thị tiến độ</h2>
          <p>Tiến độ theo môn sẽ xuất hiện sau khi em được xếp lớp.</p>
        </section>
      ) : (
        <>
          <section className="profile-overview-bar panel" aria-label="Tổng quan tiến độ">
            <div className="profile-kpi-strip">
              <div className="profile-kpi-item">
                <span>Môn theo dõi</span>
                <strong>{visibleSubjects.length}</strong>
              </div>
              <div className="profile-kpi-item">
                <span>Bài được giao đã chấm</span>
                <strong>{assignedTotal}</strong>
              </div>
              <div className="profile-kpi-item">
                <span>Lượt tự ôn đã chấm</span>
                <strong>{selfPracticeTotal}</strong>
              </div>
              <div className="profile-kpi-item">
                <span>Đợt kiểm tra vở đã chốt</span>
                <strong>{visibleNotebookTotal}</strong>
              </div>
            </div>
            {subjects.length > 1 && (
              <label className="student-field profile-filter-field">
                Lọc theo môn
                <select value={subjectFilter} onChange={(event) => setSubjectFilter(event.target.value)}>
                  <option value="all">Tất cả môn ({subjects.length})</option>
                  {subjects.map((subject) => (
                    <option key={`${subject.classroomId}-${subject.id}`} value={subject.id}>
                      {subject.name} · {subject.classroomName}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </section>

          <div className="profile-subject-grid">
            {visibleSubjects.map((subject) => {
              const subjectPoints = points.filter((point) => point.classroom_subject_id === subject.id)
              const notebookSummary = summarizeSubjectNotebooks(results?.notebooks, subject.classroomId, subject.name)
              const streams = [
                { id: 'ASSIGNED' as const, label: 'Bài được giao', icon: ClipboardCheck },
                { id: 'SELF_PRACTICE' as const, label: 'Tự ôn tập', icon: Sparkles },
              ]

              return (
                <section className="panel profile-subject-card" key={`${subject.classroomId}-${subject.id}`}>
                  <header className="profile-subject-title">
                    <span className="subject-icon"><BookOpen size={18} /></span>
                    <span>
                      <strong>{subject.name}</strong>
                      <small>{subject.classroomName}{subject.historical ? ' · chỉ đọc' : ''}</small>
                    </span>
                  </header>

                  {streams.map((stream) => {
                    const entries: ProfilePointEntry[] = subjectPoints
                      .filter((point) => point.stream === stream.id)
                      .map((point) => {
                        const earned = Number(point.earned_points)
                        const max = Number(point.max_points)
                        const score = max > 0 ? Math.round((earned / max) * 100) : 0
                        return {
                          id: point.id,
                          lessonTitle: point.lesson.title,
                          occurredAt: point.occurred_at,
                          earnedPoints: earned,
                          maxPoints: max,
                          scorePercent: Math.max(0, Math.min(100, score)),
                        }
                      })
                    const Icon = stream.icon
                    const chartPoints = buildTrendChartPoints(entries)
                    const polylinePoints = chartPoints.map((pt) => `${pt.x},${pt.y}`).join(' ')
                    const areaPoints = chartPoints.length
                      ? `${chartPoints[0].x},94 ${polylinePoints} ${chartPoints[chartPoints.length - 1].x},94`
                      : ''
                    const uniqueLessonIds = [...new Set(subjectPoints.filter((p) => p.stream === stream.id).map((p) => p.lesson_id))]

                    return (
                      <section className={`profile-stream ${stream.id === 'SELF_PRACTICE' ? 'profile-private' : ''}`} key={stream.id}>
                        <div className="profile-stream-head">
                          <h3><Icon size={15} /> {stream.label}</h3>
                          {stream.id === 'SELF_PRACTICE' && <span className="student-badge muted">Riêng tư</span>}
                        </div>

                        {entries.length === 0 ? (
                          <p className="profile-no-data">Chưa có kết quả đã chấm trong phần này.</p>
                        ) : entries.length === 1 ? (
                          <div className="profile-single-card">
                            <div>
                              <strong>{entries[0].lessonTitle}</strong>
                              <small>{formatVietnamDate(entries[0].occurredAt)} · {entries[0].earnedPoints}/{entries[0].maxPoints} điểm</small>
                            </div>
                            <span className="profile-single-score">{entries[0].scorePercent}%</span>
                          </div>
                        ) : (
                          <>
                            <div className="profile-trend-wrap">
                              <svg
                                className="profile-trend-svg"
                                viewBox="0 0 320 108"
                                role="img"
                                aria-label={`Biểu đồ xu hướng ${stream.label} môn ${subject.name} qua ${chartPoints.length} lần chấm`}
                              >
                                <line x1="16" y1="14" x2="304" y2="14" className="profile-grid-line" />
                                <line x1="16" y1="54" x2="304" y2="54" className="profile-grid-line" />
                                <line x1="16" y1="94" x2="304" y2="94" className="profile-grid-line is-base" />
                                <polygon points={areaPoints} className="profile-trend-area" />
                                <polyline points={polylinePoints} className="profile-trend-line" fill="none" />
                                {chartPoints.map((pt) => (
                                  <circle key={pt.entry.id} cx={pt.x} cy={pt.y} r="4.5" className="profile-trend-dot">
                                    <title>{`${pt.entry.lessonTitle}: ${pt.entry.scorePercent}% (${formatVietnamDate(pt.entry.occurredAt)})`}</title>
                                  </circle>
                                ))}
                              </svg>
                            </div>
                            <ol className="profile-bars">
                              {entries.map((entry) => (
                                <li key={entry.id}>
                                  <div className="profile-point-label">
                                    {entry.lessonTitle}
                                    <small>{formatVietnamDate(entry.occurredAt)}</small>
                                  </div>
                                  <div className="profile-bar-track" aria-hidden="true">
                                    <span style={{ width: `${entry.scorePercent}%` }} />
                                  </div>
                                  <strong>{entry.scorePercent}%</strong>
                                </li>
                              ))}
                            </ol>
                          </>
                        )}

                        {uniqueLessonIds.length > 0 && (
                          <ul className="profile-indicators">
                            {uniqueLessonIds.map((lessonId) => {
                              const indicator = data.progress.find((item) => item.lesson_id === lessonId && item.stream === stream.id)
                              const lesson = subjectPoints.find((point) => point.lesson_id === lessonId)?.lesson
                              return (
                                <li key={lessonId}>
                                  <div>
                                    <strong>{lesson?.title}</strong>
                                    <span className={`student-badge ${indicator?.has_difficulty ? 'warning' : ''}`}>
                                      {indicator?.has_difficulty ? 'Cần ôn thêm' : 'Đang tiến bộ'}
                                    </span>
                                  </div>
                                </li>
                              )
                            })}
                          </ul>
                        )}
                      </section>
                    )
                  })}

                  <section className="profile-stream profile-notebook-summary" aria-label={`Kiểm tra vở môn ${subject.name}`}>
                    <div className="profile-stream-head">
                      <h3><BookCheck size={15} /> Kiểm tra vở</h3>
                      <span className="student-badge muted">Không tính vào biểu đồ điểm</span>
                    </div>
                    {notebookSummary.count === 0 ? (
                      <p className="profile-no-data">Chưa có đợt kiểm tra vở được giáo viên chốt.</p>
                    ) : (
                      <div className="profile-notebook-metrics">
                        <span>Đã chốt: <strong>{notebookSummary.count} đợt</strong></span>
                        <span>Đã ghi nhận: <strong>{notebookSummary.recorded} tiêu chí</strong></span>
                        {notebookSummary.needsSupport > 0 && (
                          <span className="is-warn">Cần bổ sung: <strong>{notebookSummary.needsSupport} tiêu chí</strong></span>
                        )}
                      </div>
                    )}
                  </section>

                  <Link
                    className="student-source"
                    to={`/student/activities?view=results&subject=${subject.id}${subject.historical ? '&class=history' : ''}`}
                  >
                    Xem kết quả chi tiết
                  </Link>
                </section>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
