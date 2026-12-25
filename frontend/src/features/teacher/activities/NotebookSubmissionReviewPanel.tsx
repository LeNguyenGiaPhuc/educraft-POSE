import { useEffect, useState } from 'react'
import { ExternalLink, RotateCcw } from 'lucide-react'
import { teacherNotebookChecksApi } from '../../../lib/api/teacher/notebookChecks'
import type { TeacherNotebookResult } from '../../../lib/api/teacher/results'

const labels: Record<string, string> = {
  RECORDED: 'Đã ghi nhận',
  NEEDS_SUPPLEMENTATION: 'Cần bổ sung',
  UNDETERMINED: 'Chưa xác định',
}

function NotebookImage({ submissionId, fileId, order }: { submissionId: string; fileId: string; order: number }) {
  const [url, setUrl] = useState('')
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    let objectUrl = ''
    teacherNotebookChecksApi.downloadSubmissionFile(submissionId, fileId)
      .then(({ blob }) => {
        if (!active) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      })
      .catch(() => { if (active) setFailed(true) })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [submissionId, fileId, attempt])

  if (failed) return <button type="button" onClick={() => {
    setFailed(false)
    setAttempt(value => value + 1)
  }}>Tải lại ảnh</button>
  if (!url) return <p role="status">Đang tải ảnh…</p>
  return (
    <a className="ts-notebook-image" href={url} target="_blank" rel="noreferrer">
      <img src={url} alt={`Ảnh vở số ${order}`} />
      <span>Mở ảnh trong tab mới <ExternalLink size={15} aria-hidden="true" /></span>
    </a>
  )
}

export function NotebookSubmissionReviewPanel({ result, readOnly, onRetry }: {
  result: TeacherNotebookResult
  readOnly: boolean
  onRetry: () => void
}) {
  const [selected, setSelected] = useState('')
  const [retrying, setRetrying] = useState(false)
  const [error, setError] = useState('')
  const file = result.files.find(item => item.id === selected) ?? result.files[0]
  const failed = !result.assessment && result.processingStatus === 'FAILED'
  const ready = Boolean(result.assessment || result.feedback)
  let status = 'Đang xử lý'
  if (failed) status = 'Chấm gặp lỗi'
  if (result.feedback) status = 'Nhận xét để hoàn thiện vở'
  if (result.assessment) status = 'Giáo viên đã chốt'

  async function retry() {
    setRetrying(true)
    setError('')
    try {
      await teacherNotebookChecksApi.retryAnalysis(result.id)
      onRetry()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không thể phân tích lại. Hãy thử lại.')
    } finally {
      setRetrying(false)
    }
  }

  return (
    <>
      <div className="ts-result-summary">
        <strong role="status">{status}</strong>
        {failed && !readOnly && (
          <button type="button" className="ts-notebook-retry" disabled={retrying} onClick={() => void retry()}>
            <RotateCcw size={15} aria-hidden="true" /> {retrying ? 'Đang gửi…' : 'Phân tích lại'}
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="ts-notebook-desk">
        <section>
          <h3>Ảnh bài nộp</h3>
          <div className="ts-notebook-files">
            {result.files.map(item => (
              <button key={item.id} type="button" aria-pressed={file?.id === item.id} onClick={() => setSelected(item.id)}>
                Ảnh {item.sortOrder}
              </button>
            ))}
          </div>
          {file ? <NotebookImage key={file.id} submissionId={result.id} fileId={file.id} order={file.sortOrder} />
            : <p>Không có ảnh bài nộp.</p>}
          {result.ocrText && <details><summary>Xem bản chép AI</summary><p>{result.ocrText}</p></details>}
        </section>
        <section>
          <h3>Đánh giá theo tiêu chí</h3>
          <div className="ts-criteria-list">
            {result.criteria.map((criterion, index) => {
              const previous = result.assessment?.results.find(item => item.criterionId === criterion.id)
              const feedback = result.feedback?.find(item => item.criterion.id === criterion.id)
              const response = previous ?? feedback
              return (
                <article key={criterion.id}>
                  <strong>{index + 1}. {criterion.content}</strong>
                  {ready && <span>{labels[response?.status ?? 'UNDETERMINED']}</span>}
                  {response?.note && <p>{response.note}</p>}
                  {feedback?.evidence && <small>Bằng chứng: {feedback.evidence}</small>}
                </article>
              )
            })}
          </div>
          {result.assessment && <p className="ts-comment">
            <strong>Giáo viên đánh giá: {result.assessment.evaluator.fullName}</strong>
            {result.assessment.teacherComment && <span>{result.assessment.teacherComment}</span>}
          </p>}
        </section>
      </div>
    </>
  )
}
