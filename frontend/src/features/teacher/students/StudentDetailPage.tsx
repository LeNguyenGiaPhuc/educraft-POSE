import { useEffect, useState } from 'react'
import { AlertCircle, ArrowLeft, ArrowRight, RotateCcw } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { ApiError } from '../../../lib/api/client'
import { teacherResultsApi, type TeacherStudentProgressResult } from '../../../lib/api/teacher/results'
import { teacherWorkspacePath } from '../../../lib/api/teacher/workspace'
import { StudentProgress } from '../progress/ProgressPage'
import '../classes/classes.css'

function studentError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403) return 'Bạn không còn quyền xem học sinh trong môn này.'
    if (error.status === 404) return 'Không tìm thấy học sinh trong lớp được phân công.'
    return error.message
  }
  return 'Không thể tải tiến độ học sinh. Hãy thử lại.'
}

export function StudentDetailPage() {
  const { classroomSubjectId, studentId } = useParams()
  const [progress, setProgress] = useState<TeacherStudentProgressResult | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (!classroomSubjectId || !studentId) {
      setIsLoading(false)
      return
    }
    let cancelled = false
    setIsLoading(true)
    setLoadError('')
    teacherResultsApi.getStudentProgress(classroomSubjectId, studentId)
      .then((result) => {
        if (!cancelled) setProgress(result)
      })
      .catch((error) => {
        if (!cancelled) {
          setProgress(null)
          setLoadError(studentError(error))
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })
    return () => { cancelled = true }
  }, [classroomSubjectId, studentId, reloadKey])

  if (isLoading) return <div className="page-content tw-page"><p role="status">Đang tải tiến độ học sinh...</p></div>

  if (loadError || !progress) {
    return (
      <div className="page-content tw-page">
        <div className="panel tc-empty" role="alert">
          <AlertCircle size={28} />
          <h2>Không thể tải hồ sơ học sinh</h2>
          <p>{loadError || 'Thiếu thông tin học sinh.'}</p>
          <button type="button" className="ti-button primary" onClick={() => setReloadKey((value) => value + 1)}>
            <RotateCcw size={15} /> Thử lại
          </button>
        </div>
      </div>
    )
  }

  const context = progress.classroomSubject
  const workspacePath = `${teacherWorkspacePath(context.classroom.id, context.id)}?tab=students`
  const aiSummaryPath = `/teacher/ai-summary/${progress.student.id}?classroomId=${encodeURIComponent(context.classroom.id)}&classroomSubjectId=${encodeURIComponent(context.id)}`
  const initial = progress.student.fullName.trim().slice(0, 1).toLocaleUpperCase('vi-VN') || 'H'

  return (
    <div className="page-content tw-page">
      <div className="tc-breadcrumb">
        <Link to={workspacePath} className="tc-back-link">
          <ArrowLeft size={16} /> Quay lại danh sách học sinh
        </Link>
      </div>

      <header className="tw-student-hero">
        <div className="tw-student-hero-main">
          <span className="tw-student-hero-avatar" aria-hidden="true">{initial}</span>
          <div>
            <span className="tw-classroom-plaque">{context.classroom.name} · {context.subject.name}</span>
            <h1>{progress.student.fullName}</h1>
            <p>@{progress.student.username} · Năm học {context.classroom.academicYear}</p>
          </div>
        </div>
        <Link className="ti-button" to={aiSummaryPath}>
          <span>Chủ đề đã hỏi AI</span>
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </header>

      <StudentProgress progress={progress} />
    </div>
  )
}
