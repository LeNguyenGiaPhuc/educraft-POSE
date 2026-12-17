import { ArrowLeft, ArrowRight, ClipboardList, MessageCircle, Sparkles } from 'lucide-react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import type { StudentWorkspace } from '../../../lib/api/student'
import { useApiData } from '../../../lib/api/useApiData'
import '../student.css'
import './subjects.css'

export function SubjectDetailPage() {
  const { subjectId } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const { data, loading, error } = useApiData<StudentWorkspace>('/student/workspace')
  if (loading) return <div className="page-content student-page"><p role="status">Đang tải môn học…</p></div>
  if (error) return <div className="page-content student-page"><section className="panel student-empty" role="alert"><h2>Không tải được môn học</h2><p>{error}</p></section></div>
  if (!data) return null

  const historicMemberships = data.history
  const subject = data.current?.subjects.find((item) => item.id === subjectId)
    ?? historicMemberships.flatMap((membership) => membership.subjects).find((item) => item.id === subjectId)
  const historical = Boolean(subject && historicMemberships.some((membership) => membership.subjects.some((item) => item.id === subject.id)))
  if (!subject) return <Navigate to="/student/subjects" replace />
  const membership = historical ? historicMemberships.find((item) => item.subjects.some((entry) => entry.id === subject.id)) : data.current
  const lessons = subject.lessons
  const query = historical ? '?class=history' : ''
  const classroomName = membership?.classroom.name ?? ''

  function openAssistantInPlace() {
    const next = new URLSearchParams(searchParams)
    next.set('assistant', 'open')
    next.set('subject', subject!.id)
    if (historical) next.set('class', 'history')
    setSearchParams(next)
  }

  return (
    <div className="page-content student-page subject-detail-page">
      <Link className="student-back-link" to={`/student/subjects${query}`}>
        <ArrowLeft size={16} aria-hidden="true" /> Về danh sách môn học
      </Link>

      <header className="page-heading subject-detail-hero student-studio-hero student-studio-hero--page">
        <div>
          <h1>{subject.name}</h1>
          <span>{classroomName}</span>
          <div className="subject-detail-meta">
            <span>{subject.teacher?.name ?? 'Chưa phân công giáo viên'}</span>
            <span>{membership?.classroom.academicYear}</span>
            {historical && <span>Lớp đã học · chỉ xem</span>}
          </div>
        </div>
      </header>

      <div className="subject-detail-layout">
        <section className="panel subject-lessons-panel">
          <div className="student-panel-heading">
            <h2>Bài học trong môn</h2>
            <span className="student-count-pill">{lessons.length} bài</span>
          </div>
          {lessons.length ? (
            <div className="subject-lesson-rows">
              {lessons.map((lesson, index) => (
                <Link to={`/student/lessons/${lesson.id}${query}`} key={lesson.id}>
                  <span className="subject-icon">{String(index + 1).padStart(2, '0')}</span>
                  <span>
                    <strong>{lesson.title}</strong>
                    <small>{lesson.materials.length} học liệu đã công bố</small>
                  </span>
                  <ArrowRight aria-hidden="true" size={18} />
                </Link>
              ))}
            </div>
          ) : (
            <p className="student-muted">Chưa có bài học được công bố.</p>
          )}
        </section>

        <nav className="subject-actions" aria-label="Hành động trong môn">
          <Link to={`/student/activities${query}${query ? '&' : '?'}subject=${subject.id}`}>
            <ClipboardList aria-hidden="true" size={18} />
            <strong>Bài tập & kết quả</strong>
            <ArrowRight aria-hidden="true" size={16} />
          </Link>
          {!historical && (
            <Link to={`/student/practice${query}${query ? '&' : '?'}subject=${subject.id}`}>
              <Sparkles aria-hidden="true" size={18} />
              <strong>Tự ôn môn này</strong>
              <ArrowRight aria-hidden="true" size={16} />
            </Link>
          )}
          <button type="button" className="subject-action-button" onClick={openAssistantInPlace}>
            <MessageCircle aria-hidden="true" size={18} />
            <strong>{historical ? 'Lịch sử hỏi đáp' : 'Hỏi trợ lý học tập'}</strong>
            <ArrowRight aria-hidden="true" size={16} />
          </button>
        </nav>
      </div>
    </div>
  )
}
