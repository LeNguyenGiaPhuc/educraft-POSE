import { StudentSourceLink } from '../sources/StudentSourceDialog'
import { useState } from 'react'
import { ArrowLeft, ArrowRight, ClipboardList, Download, FileText, MessageCircle, Sparkles } from 'lucide-react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import { studentApi, type StudentLesson, type StudentLessonSummary, type StudentWorkspace } from '../../../lib/api/student'
import { useApiData } from '../../../lib/api/useApiData'
import { useStudentScenario } from '../useStudentScenario'
import '../student.css'
import './subjects.css'
import './lesson-summary.css'

function LessonSummary({ lessonId, hasSources }: { lessonId: string; hasSources: boolean }) {
  const [result, setResult] = useState<StudentLessonSummary | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function generate() {
    if (loading) return
    setLoading(true)
    setError('')
    try {
      setResult(await studentApi.summarizeLesson(lessonId))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể tạo tóm tắt. Vui lòng thử lại.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="lesson-ai-summary" aria-labelledby="lesson-ai-summary-title">
      <div className="lesson-ai-summary-heading">
        <div>
          <span className="student-overline">Học từ nguồn</span>
          <h2 id="lesson-ai-summary-title">Tóm tắt AI</h2>
        </div>
        <button type="button" className="student-action secondary" disabled={!hasSources || loading} onClick={() => void generate()}>
          {loading ? 'Đang tóm tắt…' : result ? 'Tạo lại tóm tắt' : 'Tạo tóm tắt'}
        </button>
      </div>
      {!hasSources && <p>Chưa có học liệu đã xử lý để tóm tắt.</p>}
      {loading && <p role="status">Đang đọc học liệu và đối chiếu nguồn…</p>}
      {error && <p className="lesson-ai-summary-error" role="alert">{error}</p>}
      {result && (
        <div className="lesson-ai-summary-result" aria-live="polite">
          <p>{result.summary}</p>
          <h3>Nguồn tham khảo</h3>
          <ol>
            {result.sources.map((source) => (
              <li key={source.segmentId}>
                <StudentSourceLink segmentId={source.segmentId}>{source.materialName}</StudentSourceLink>
                <span>{source.position}</span>
                <blockquote>{source.excerpt}</blockquote>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  )
}

export function LessonPage() {
  const { lessonId = '' } = useParams()
  const { data: workspace } = useApiData<StudentWorkspace>('/student/workspace')
  const { scenario } = useStudentScenario(workspace)
  const { data: lesson, loading, error } = useApiData<StudentLesson>(`/student/lessons/${encodeURIComponent(lessonId)}`)
  const [searchParams, setSearchParams] = useSearchParams()
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [downloadError, setDownloadError] = useState('')
  if (loading) return <div className="page-content student-page"><p role="status">Đang tải bài học…</p></div>
  if (error) return <div className="page-content student-page"><section className="panel student-empty" role="alert"><h2>Không tải được bài học</h2><p>{error}</p></section></div>
  if (!lesson) return <Navigate to="/student/subjects" replace />

  const historic = lesson.classroom?.status === 'ARCHIVED' || scenario === 'history-only' || searchParams.get('class') === 'history'
  const query = historic ? '?class=history' : ''
  const selectedMaterialId = searchParams.get('source')
  const selectedMaterial = lesson.materials.find((material) => material.id === selectedMaterialId)
  const usableMaterials = lesson.materials.filter((material) => material.versions.some((version) => version.processingStatus === 'PROCESSED'))

  function openAssistantInPlace() {
    const next = new URLSearchParams(searchParams)
    next.set('assistant', 'open')
    if (lesson?.subject?.id) next.set('subject', lesson.subject.id)
    if (historic) next.set('class', 'history')
    setSearchParams(next)
  }

  async function downloadMaterial(materialId: string, fallbackName: string) {
    if (downloadingId) return
    setDownloadingId(materialId)
    setDownloadError('')
    try {
      const file = await studentApi.downloadMaterial(lessonId, materialId)
      const url = URL.createObjectURL(file.blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = file.fileName ?? fallbackName
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (cause) {
      setDownloadError(cause instanceof Error ? cause.message : 'Không thể tải học liệu. Vui lòng thử lại.')
    } finally {
      setDownloadingId(null)
    }
  }

  return (
    <div className="page-content student-page lesson-reading-page">
      <Link className="student-back-link" to={lesson.subject?.id ? `/student/subjects/${lesson.subject.id}${query}` : `/student/subjects${query}`}>
        <ArrowLeft size={16} aria-hidden="true" /> Về môn học
      </Link>

      <header className="page-heading lesson-reading-hero student-studio-hero student-studio-hero--page student-studio-hero--butter">
        <div>
          <h1>{lesson.title}</h1>
          <span>{lesson.subject?.name} · {lesson.classroom?.name}</span>
        </div>
      </header>

      <div className="lesson-reading-layout">
        <article className="panel lesson-reading-content">
          <h2 className="lesson-content-label">Học liệu bài giảng</h2>
          {lesson.materials.length ? (
            <div className="lesson-source-box">
              <strong>Chọn nguồn học liệu</strong>
              {lesson.materials.map((material) => {
                const version = material.versions[0]
                const ready = version?.processingStatus === 'PROCESSED'
                return (
                  <div key={material.id} className="lesson-source-row">
                    <button
                      type="button"
                      className="student-source-btn"
                      aria-pressed={selectedMaterialId === material.id}
                      disabled={!ready}
                      onClick={() => {
                        const updated = new URLSearchParams(searchParams)
                        updated.set('source', material.id)
                        setSearchParams(updated)
                      }}
                    >
                      <FileText aria-hidden="true" size={16} />
                      <span>{material.name}{version ? ` · v${version.number}` : ' · Chưa xử lý'}</span>
                    </button>
                    {ready && <button type="button" className="student-action secondary lesson-source-download" disabled={downloadingId !== null} onClick={() => void downloadMaterial(material.id, material.name)}>
                      <Download size={15} aria-hidden="true" /> {downloadingId === material.id ? 'Đang tải…' : 'Tải học liệu'}
                    </button>}
                    {!ready && <small>Học liệu chưa xử lý xong.</small>}
                  </div>
                )
              })}
              {downloadError && <p role="alert" className="lesson-ai-summary-error">{downloadError}</p>}
            </div>
          ) : (
            <p className="student-notice">Bài học đã công bố nhưng chưa có học liệu được đính kèm.</p>
          )}

          {selectedMaterial && (
            <section className="lesson-material-preview" aria-live="polite">
              <span className="lesson-preview-kicker">Nội dung trích xuất</span>
              <h2>{selectedMaterial.name}</h2>
              {selectedMaterial.versions[0]?.sources.length ? (
                selectedMaterial.versions[0].sources.map((source) => (
                  <blockquote key={source.id}>
                    <p>{source.content}</p>
                    <small>{source.position}</small>
                  </blockquote>
                ))
              ) : (
                <p>Học liệu chưa có đoạn nội dung được trích xuất.</p>
              )}
            </section>
          )}

          {historic ? (
            <p className="student-notice">Lớp đã học chỉ cho phép xem lại, không tạo tóm tắt AI mới.</p>
          ) : (
            <LessonSummary key={lesson.id} lessonId={lesson.id} hasSources={usableMaterials.length > 0} />
          )}
        </article>

        <aside className="lesson-reading-aside">
          <nav className="panel" aria-label="Tiếp tục học">
            <h2>Tiếp theo</h2>
            <button type="button" className="lesson-aside-btn" onClick={openAssistantInPlace}>
              <MessageCircle aria-hidden="true" size={18} />
              <strong>{historic ? 'Lịch sử hỏi đáp' : 'Hỏi trợ lý học tập'}</strong>
              <ArrowRight aria-hidden="true" size={16} />
            </button>
            {!historic && (
              <Link to={`/student/practice${query}${query ? '&' : '?'}subject=${lesson.subject?.id}&lesson=${lesson.id}`}>
                <Sparkles aria-hidden="true" size={18} />
                <strong>Tự ôn bài này</strong>
                <ArrowRight aria-hidden="true" size={16} />
              </Link>
            )}
            <Link to={`/student/activities${query}${query ? '&' : '?'}subject=${lesson.subject?.id}`}>
              <ClipboardList aria-hidden="true" size={18} />
              <strong>Bài tập & kết quả</strong>
              <ArrowRight aria-hidden="true" size={16} />
            </Link>
          </nav>
        </aside>
      </div>
    </div>
  )
}
