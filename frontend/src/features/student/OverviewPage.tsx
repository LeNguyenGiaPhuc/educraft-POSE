import { useState } from 'react'
import { ArrowRight, BookOpen, CalendarDays, ClipboardList } from 'lucide-react'
import { Link } from 'react-router'
import studentIllustration from '../../assets/educraft/illustrations/student-overview.webp'
import { useApiData } from '../../lib/api/useApiData'
import { formatVietnamDateTime } from '../../lib/date/format'
import type { StudentActivity, StudentWorkspace } from '../../lib/api/student'
import { StudentScenarioControl } from './ScenarioControl'
import { useStudentScenario } from './useStudentScenario'
import './student.css'

function firstGivenName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/)
  return parts[parts.length - 1] || fullName
}

function getDeadlineTimestamp(activity: StudentActivity): number {
  if (activity.kind === 'NOTEBOOK_CHECK') {
    const period = activity.notebookCheck?.periods[0]
    if (!period || period.closed_at) return Number.POSITIVE_INFINITY
    const parsed = Date.parse(period.due_at)
    return Number.isFinite(parsed) ? parsed : Number.POSITIVE_INFINITY
  }
  const parsed = activity.closes_at ? Date.parse(activity.closes_at) : Number.POSITIVE_INFINITY
  return Number.isFinite(parsed) ? parsed : Number.POSITIVE_INFINITY
}

function formatDeadlineLabel(activity: StudentActivity): string {
  if (activity.kind === 'NOTEBOOK_CHECK') {
    const period = activity.notebookCheck?.periods[0]
    return period ? `Hạn ${formatVietnamDateTime(period.due_at)}` : 'Đang mở'
  }
  return activity.closes_at ? `Hạn ${formatVietnamDateTime(activity.closes_at)}` : 'Không giới hạn hạn nộp'
}

export function StudentOverviewPage() {
  const [now] = useState(() => Date.now())
  const { data: workspace, loading: workspaceLoading, error: workspaceError } = useApiData<StudentWorkspace>('/student/workspace')
  const { scenario, setScenario } = useStudentScenario(workspace)
  const { data: activities, loading: activitiesLoading, error: activitiesError } = useApiData<StudentActivity[]>('/student/activities')

  if (workspaceLoading || activitiesLoading) {
    return (
      <div className="page-content student-page">
        <div className="student-loading" role="status">
          <p>Đang tải không gian học tập…</p>
        </div>
      </div>
    )
  }

  if (workspaceError || activitiesError) {
    return (
      <div className="page-content student-page">
        <section className="panel student-empty" role="alert">
          <h2>Không tải được dữ liệu học tập</h2>
          <p>{workspaceError || activitiesError}</p>
        </section>
      </div>
    )
  }

  if (!workspace) return null

  const membership = scenario === 'history-only' ? workspace.history[0] : workspace.current
  const visibleSubjects = membership?.subjects ?? []
  const publishedLessonCount = visibleSubjects.reduce((total, subject) => total + subject.lessons.length, 0)
  const currentSubjectIds = new Set(workspace.current?.subjects.map((subject) => subject.id) ?? [])
  const historySubjectIds = new Set(workspace.history.flatMap((entry) => entry.subjects.map((subject) => subject.id)))
  const historyActivityCount = (activities ?? []).filter((activity) => historySubjectIds.has(activity.classroom_subject_id)).length

  const openActivities = scenario === 'current'
    ? (activities ?? [])
        .filter((activity) => {
          if (!currentSubjectIds.has(activity.classroom_subject_id) || activity.status !== 'PUBLISHED') return false
          if (activity.closes_at && (!Number.isFinite(Date.parse(activity.closes_at)) || Date.parse(activity.closes_at) <= now)) return false
          if (activity.kind === 'EXERCISE') return !activity.exercise?.submissions.length
          const latestPeriod = activity.notebookCheck?.periods[0]
          return Boolean(
            latestPeriod
            && !latestPeriod.closed_at
            && Date.parse(latestPeriod.due_at) > now
            && !latestPeriod.submissions.some((submission) => submission.status === 'CURRENT')
          )
        })
        .sort((left, right) => getDeadlineTimestamp(left) - getDeadlineTimestamp(right))
    : []

  const historyQuery = scenario === 'history-only' ? '?class=history' : ''
  const primaryCta = scenario === 'current'
    ? openActivities.length > 0
      ? { to: `/student/activities?activity=${encodeURIComponent(openActivities[0].id)}`, label: 'Làm việc cần nộp' }
      : { to: '/student/subjects', label: 'Mở môn học' }
    : { to: '/student/subjects?class=history', label: 'Xem môn lớp cũ' }

  return (
    <div className="page-content student-page student-overview">
      <section className="student-overview-hero" aria-labelledby="student-overview-title">
        <div className="student-overview-hero-copy">
          <div className="student-overview-hero-meta">
            {scenario !== 'unassigned' && (
              <span className="student-overview-badge">
                {scenario === 'current'
                  ? `${workspace.current?.classroom.name} · Năm học ${workspace.current?.classroom.academicYear}`
                  : `${membership?.classroom.name} · Lớp đã học (chỉ xem)`}
              </span>
            )}
            <StudentScenarioControl workspace={workspace} scenario={scenario} onScenarioChange={setScenario} />
          </div>
          <h1 id="student-overview-title">Chào {firstGivenName(workspace.student.name)}, hôm nay mình học gì?</h1>
          <p>
            {scenario === 'unassigned'
              ? 'Không gian bài học, bài tập và kết quả sẽ xuất hiện ngay khi em được xếp lớp.'
              : scenario === 'history-only'
                ? 'Xem lại học liệu và kết quả đã lưu của lớp học trước.'
                : openActivities.length > 0
                  ? `Em đang có ${openActivities.length} hoạt động cần hoàn thành trong lớp hiện tại.`
                  : 'Mọi bài được giao hiện tại đã hoàn thành. Em có thể ôn thêm theo từng bài học.'}
          </p>
          {scenario !== 'unassigned' && (
            <Link className="student-overview-cta" to={primaryCta.to}>
              <span>{primaryCta.label}</span>
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
          )}
        </div>
        <img src={studentIllustration} alt="" aria-hidden="true" fetchPriority="high" />
      </section>

      {scenario === 'unassigned' ? (
        <section className="panel student-empty">
          <BookOpen size={32} aria-hidden="true" />
          <h2>Chưa có lớp học được phân công</h2>
          <p>Khi quản trị viên xếp lớp, môn học và bài tập sẽ xuất hiện tại đây.</p>
          <p className="student-muted">Nếu thông tin này chưa đúng, hãy liên hệ giáo viên hoặc quản trị viên.</p>
        </section>
      ) : (
        <>
          {scenario === 'history-only' && (
            <div className="student-notice" role="status">
              <BookOpen size={18} aria-hidden="true" />
              <div>
                <strong>Lớp đã học · chế độ chỉ xem</strong>
                <p>Em vẫn xem được bài học và kết quả cũ, nhưng không thể nộp bài hay tạo bài tự ôn mới.</p>
              </div>
            </div>
          )}

          <section className="student-stat-grid" aria-label="Tổng quan học tập">
            <Link className="student-stat-card is-subject" to={`/student/subjects${historyQuery}`}>
              <p>Môn học</p>
              <strong>{String(visibleSubjects.length).padStart(2, '0')}</strong>
              <small>Xem danh sách môn học</small>
            </Link>
            <Link className="student-stat-card is-work" to={`/student/activities${historyQuery}`}>
              <p>{scenario === 'current' ? 'Việc cần nộp' : 'Hoạt động lớp cũ'}</p>
              <strong>{String(scenario === 'current' ? openActivities.length : historyActivityCount).padStart(2, '0')}</strong>
              <small>{scenario === 'current' ? 'Hoạt động đang mở hạn' : 'Mở bài tập & kết quả'}</small>
            </Link>
            <Link className="student-stat-card is-lessons" to={`/student/subjects${historyQuery}`}>
              <p>Bài đã công bố</p>
              <strong>{String(publishedLessonCount).padStart(2, '0')}</strong>
              <small>Đọc tài liệu và tóm tắt AI</small>
            </Link>
          </section>

          <div className="student-overview-grid">
            <section className="panel student-next-panel" aria-labelledby="student-upcoming-title">
              <div className="student-panel-inline-head">
                <h2 id="student-upcoming-title">
                  {scenario === 'current' ? 'Hạn nộp sắp tới' : 'Xem lại việc đã học'}
                </h2>
                <Link className="student-inline-more" to={`/student/activities${historyQuery}`}>
                  Xem tất cả <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>

              {scenario === 'history-only' ? (
                <div className="student-quick-list">
                  <Link className="student-quick-link" to="/student/subjects?class=history">
                    <BookOpen size={18} aria-hidden="true" />
                    <span>
                      <strong>Học liệu lớp cũ</strong>
                      <small>{visibleSubjects.length} môn học và {publishedLessonCount} bài đã công bố</small>
                    </span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </Link>
                  <Link className="student-quick-link" to="/student/activities?view=results&class=history">
                    <ClipboardList size={18} aria-hidden="true" />
                    <span>
                      <strong>Kết quả & phản hồi đã lưu</strong>
                      <small>Xem lại điểm số và tiêu chí kiểm tra vở</small>
                    </span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </Link>
                </div>
              ) : openActivities.length === 0 ? (
                <div className="student-calm-empty">
                  <p>Em chưa có bài nào sắp đến hạn.</p>
                  <Link className="student-action secondary" to="/student/practice">Tự ôn theo bài học</Link>
                </div>
              ) : (
                <ul className="student-deadline-list">
                  {openActivities.slice(0, 4).map((activity) => (
                    <li key={activity.id}>
                      <Link className="student-deadline-item" to={`/student/activities?activity=${encodeURIComponent(activity.id)}`}>
                        <span className="student-deadline-tag">
                          {activity.kind === 'NOTEBOOK_CHECK'
                            ? 'Kiểm tra vở'
                            : activity.exercise?.exercise_type === 'QUIZ'
                              ? 'Trắc nghiệm'
                              : 'Tự luận'}
                        </span>
                        <span className="student-deadline-copy">
                          <strong>{activity.title}</strong>
                          <small>{activity.classroomSubject.subject.name} · {formatDeadlineLabel(activity)}</small>
                        </span>
                        <ArrowRight size={16} aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="panel student-side-panel" aria-labelledby="student-shortcuts-title">
              <h2 id="student-shortcuts-title">Đi nhanh</h2>
              <div className="student-quick-grid">
                <Link className="student-quick-link" to={`/student/subjects${historyQuery}`}>
                  <BookOpen size={18} aria-hidden="true" />
                  <span>
                    <strong>Môn học của em</strong>
                    <small>Đọc học liệu và tạo tóm tắt</small>
                  </span>
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
                <Link className="student-quick-link" to={`/student/activities${historyQuery}`}>
                  <ClipboardList size={18} aria-hidden="true" />
                  <span>
                    <strong>Bài tập & kết quả</strong>
                    <small>Làm bài được giao và xem điểm</small>
                  </span>
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
                <Link className="student-quick-link" to={`/student/calendar${scenario === 'current' ? '' : `?scenario=${scenario}`}`}>
                  <CalendarDays size={18} aria-hidden="true" />
                  <span>
                    <strong>Lịch học tập</strong>
                    <small>Theo dõi mốc thời gian và hạn nộp</small>
                  </span>
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  )
}
