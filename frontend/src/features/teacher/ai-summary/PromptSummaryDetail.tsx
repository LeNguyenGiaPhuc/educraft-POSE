import { useEffect, useState } from 'react'
import { AlertCircle, ArrowLeft, BookOpen, LoaderCircle, RefreshCw } from 'lucide-react'
import { Link } from 'react-router'
import { teacherResultsApi, type TeacherStudentAiSummary } from '../../../lib/api/teacher/results'
import { formatVietnamDateTime } from '../../../lib/date/format'
import type { PromptSummaryStudent } from './promptSummaryTypes'

type Props = {
  student: PromptSummaryStudent
  summary?: TeacherStudentAiSummary | null
  academicYear: string
  backSearch: string
  onRetry?: () => void
  retrying?: boolean
}

function statusCopy(status: TeacherStudentAiSummary['status']) {
  if (status === 'PENDING') return 'Đang chờ tổng hợp mới'
  if (status === 'PROCESSING') return 'Đang cập nhật tổng hợp AI'
  if (status === 'FAILED') return 'Tổng hợp AI chưa hoàn tất'
  return 'Đã cập nhật tổng hợp AI'
}

export function PromptSummaryDetail({ student, summary: initialSummary, academicYear, backSearch, onRetry, retrying: externalRetrying = false }: Props) {
  const managesSummary = initialSummary === undefined
  const [summary, setSummary] = useState<TeacherStudentAiSummary | null>(initialSummary ?? null)
  const [loading, setLoading] = useState(managesSummary)
  const [error, setError] = useState('')
  const [retrying, setRetrying] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    if (!managesSummary) {
      setSummary(initialSummary ?? null)
      setLoading(false)
      return
    }

    let cancelled = false
    let polling = false
    let pollId: number | undefined
    const load = async () => {
      if (cancelled || polling) return
      polling = true
      setLoading(true)
      try {
        const next = await teacherResultsApi.getStudentAiSummary(student.subjectId, student.studentId)
        if (cancelled) return
        setSummary(next)
        setError('')
        if (next.status !== 'PENDING' && next.status !== 'PROCESSING' && pollId !== undefined) {
          window.clearInterval(pollId)
          pollId = undefined
        }
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Không thể tải tổng hợp AI.')
      } finally {
        polling = false
        if (!cancelled) setLoading(false)
      }
    }
    pollId = window.setInterval(() => void load(), 5_000)
    void load()
    return () => {
      cancelled = true
      if (pollId !== undefined) window.clearInterval(pollId)
    }
  }, [initialSummary, managesSummary, refreshKey, student.studentId, student.subjectId])

  async function retrySummary() {
    if (onRetry) {
      onRetry()
      return
    }
    if (!summary || summary.status !== 'FAILED' || retrying) return
    setRetrying(true)
    try {
      const next = await teacherResultsApi.retryStudentAiSummary(student.subjectId, student.studentId)
      setSummary((current) => current ? { ...current, status: next.status, requestedVersion: next.requestedVersion } : current)
      setError('')
      setRefreshKey((value) => value + 1)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể thử lại tổng hợp AI.')
    } finally {
      setRetrying(false)
    }
  }

  const showSnapshot = summary?.status === 'READY' || Boolean(summary?.generatedAt)
  const displayTopics = showSnapshot ? (summary?.topics ?? []) : []
  const isRetrying = retrying || externalRetrying
  const isUpdatingSnapshot = showSnapshot && (summary?.status === 'PENDING' || summary?.status === 'PROCESSING')
  const isFailedSnapshot = showSnapshot && summary?.status === 'FAILED'
  return (
    <div className="page-content tc-page ai-dossier-page">
      <div className="tc-breadcrumb">
        <Link to={`/teacher/ai-summary${backSearch}`} className="tc-back-link">
          <ArrowLeft size={16} /> Quay lại danh sách học sinh hỏi AI
        </Link>
      </div>

      <header className="ai-dossier-hero">
        <div className="ai-dossier-heading">
          <span className="ai-dossier-eyebrow">
            Lớp {student.classroomName} · Môn {student.subjectName} · Năm học {academicYear}
          </span>
          <h1>{student.studentName}</h1>
        </div>
        {summary && summary.status !== 'READY' && (
          <div className="ai-summary-status" data-status={summary.status}>
            <span className="ai-summary-status-copy">
              <span className="ai-summary-status-dot" aria-hidden="true" />
              <strong>{statusCopy(summary.status)}</strong>
            </span>
            {summary.status === 'FAILED' && (
              <button type="button" className="ai-summary-retry" onClick={() => void retrySummary()} disabled={isRetrying}>
                <RefreshCw size={14} aria-hidden="true" /> {isRetrying ? 'Đang thử lại…' : 'Thử lại tổng hợp AI'}
              </button>
            )}
          </div>
        )}
      </header>

      {loading && !summary && (
        <section className="panel ai-topic-section">
          <p className="ai-summary-state" role="status"><LoaderCircle className="spin" size={18} /> Đang tải tổng hợp học tập…</p>
        </section>
      )}
      {loading && summary && (
        <p className="ai-summary-state" role="status"><LoaderCircle className="spin" size={18} /> Đang kiểm tra bản cập nhật...</p>
      )}
      {error && (
        <p className="ai-summary-state is-error" role="alert"><AlertCircle size={17} /> {error}</p>
      )}
      {isUpdatingSnapshot && (
        <p className="ai-summary-state" role="status">Đang cập nhật; hiển thị bản tổng hợp gần nhất</p>
      )}
      {isFailedSnapshot && (
        <p className="ai-summary-state is-error" role="status">Lần cập nhật mới chưa hoàn tất; đang hiển thị bản tổng hợp gần nhất.</p>
      )}
      {summary && !showSnapshot && (summary.status === 'PENDING' || summary.status === 'PROCESSING') && (
        <section className="panel ai-topic-section">
          <p className="ai-summary-state" role="status"><LoaderCircle className="spin" size={18} /> Đang tổng hợp học tập…</p>
        </section>
      )}
      {summary?.status === 'FAILED' && !showSnapshot && (
        <section className="panel ai-topic-section">
          <p className="ai-summary-state is-error" role="alert"><AlertCircle size={17} /> Chưa tạo được bản tổng hợp. Hãy thử lại.</p>
        </section>
      )}

      {showSnapshot && (
        <div className="ai-dossier-grid">
          <div className="ai-dossier-main">
            {summary?.summary && (
              <section className="panel ai-summary-narrative">
                <div className="ai-dossier-card-head">
                  <h2>Tóm tắt học tập</h2>
                  <div className="ai-summary-meta">
                    <span>{summary.promptCount} lượt trao đổi</span>
                    {summary.generatedAt && <span>Cập nhật {formatVietnamDateTime(summary.generatedAt)}</span>}
                  </div>
                </div>
                <p>{summary.summary}</p>
              </section>
            )}

            {summary?.learningSignals.length ? (
              <section className="panel ai-summary-signals">
                <h3>Tín hiệu cần lưu ý</h3>
                <ul>
                  {summary.learningSignals.map((signal) => (
                    <li key={signal}>{signal}</li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>

          <aside className="panel ai-dossier-topics">
            <div className="ai-topics-heading">
              <h2>Chủ đề đã hỏi</h2>
              <span className="ai-topics-count">{displayTopics.length}</span>
            </div>

            {displayTopics.length === 0 ? (
              <div className="tc-empty ai-topic-empty">
                <h3>Chưa ghi nhận chủ đề nào</h3>
              </div>
            ) : (
              <ol className="ai-topic-list">
                {displayTopics.map((topic, index) => (
                  <li key={`${topic.label}-${topic.count}`} className="ai-topic-card">
                    <span className="ai-topic-index">{String(index + 1).padStart(2, '0')}</span>
                    <div className="ai-topic-copy">
                      <h3 className="ai-topic-title">{topic.label}</h3>
                      <div className="ai-topic-footer">
                        <BookOpen size={14} aria-hidden="true" />
                        <span>{topic.count} lượt xuất hiện</span>
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </aside>
        </div>
      )}
    </div>
  )
}
