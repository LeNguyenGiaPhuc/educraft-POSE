import { useEffect, useState } from 'react'
import { AlertCircle, ArrowLeft, BookOpen, LoaderCircle, RefreshCw, Sparkles } from 'lucide-react'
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
  return (
    <div className="page-content tc-page">
      <div className="tc-breadcrumb">
        <Link to={`/teacher/ai-summary${backSearch}`} className="tc-back-link">
          <ArrowLeft size={16} /> Quay lại danh sách học sinh hỏi AI
        </Link>
      </div>
      <div className="page-heading">
        <h1>Chủ đề học sinh đã hỏi: {student.studentName}</h1>
        <p>Lớp {student.classroomName} · Môn {student.subjectName} · Năm học {academicYear}</p>
      </div>
      <section className="panel ai-topic-section">
        <div className="ai-summary-status" data-status={summary?.status ?? 'PENDING'}><span><Sparkles size={18} /><strong>{summary ? statusCopy(summary.status) : 'Đang tải tổng hợp AI'}</strong></span>{summary?.status === 'FAILED' && <button type="button" className="ai-summary-retry" onClick={() => void retrySummary()} disabled={isRetrying}><RefreshCw size={14} /> {isRetrying ? 'Đang thử lại…' : 'Thử lại tổng hợp AI'}</button>}</div>
        {loading && !summary && <p className="ai-summary-state" role="status"><LoaderCircle className="spin" size={18} /> Đang tải tổng hợp học tập…</p>}
        {error && <p className="ai-summary-state is-error" role="alert"><AlertCircle size={17} /> {error}</p>}
        {summary && !showSnapshot && (summary.status === 'PENDING' || summary.status === 'PROCESSING') && <p className="ai-summary-state" role="status"><LoaderCircle className="spin" size={18} /> Đang tổng hợp học tập…</p>}
        {summary?.status === 'FAILED' && !showSnapshot && <p className="ai-summary-state is-error" role="alert"><AlertCircle size={17} /> Chưa tạo được bản tổng hợp. Hãy thử lại.</p>}
        {showSnapshot && summary?.summary && <section className="ai-summary-narrative"><div className="tc-section-title"><BookOpen size={18} /><h2>Tóm tắt học tập</h2></div><p>{summary.summary}</p><div className="ai-summary-meta"><span>{summary.promptCount} lượt trao đổi</span>{summary.generatedAt && <span>Cập nhật {formatVietnamDateTime(summary.generatedAt)}</span>}</div></section>}
        {showSnapshot && summary?.learningSignals.length ? <section className="ai-summary-signals"><h3>Tín hiệu cần lưu ý</h3><ul>{summary.learningSignals.map((signal) => <li key={signal}>{signal}</li>)}</ul></section> : null}
        {showSnapshot && <><div className="tc-section-title ai-topics-heading"><Sparkles size={18} /><h2>Chủ đề đã hỏi ({displayTopics.length})</h2></div>{displayTopics.length === 0 ? <div className="tc-empty ai-topic-empty"><h3>Chưa ghi nhận chủ đề nào</h3></div> : <div className="ai-topic-list">{displayTopics.map((topic) => <div key={`${topic.label}-${topic.count}`} className="ai-topic-card"><div className="ai-topic-header"><span className="ai-topic-badge">Chủ đề kiến thức</span>{summary?.generatedAt && <span className="ai-topic-date">Tổng hợp tự động</span>}</div><h3 className="ai-topic-title">{topic.label}</h3><div className="ai-topic-footer"><BookOpen size={14} /><span>{topic.count} lượt xuất hiện trong phạm vi môn đang phụ trách</span></div></div>)}</div>}</>}
      </section>
    </div>
  )
}
