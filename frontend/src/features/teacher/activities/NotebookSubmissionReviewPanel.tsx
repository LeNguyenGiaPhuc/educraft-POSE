import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ExternalLink, FileImage, RotateCcw } from 'lucide-react'
import { ApiError } from '../../../lib/api/client'
import { formatVietnamDateTime } from '../../../lib/date/format'
import {
  teacherNotebookChecksApi,
  type TeacherCriterionStatus,
  type TeacherNotebookSubmissionReview,
} from '../../../lib/api/teacher/notebookChecks'
import { buildTeacherReviewDraft, isCurrentReviewRequest, submissionStatusLabel } from './notebookReviewState'

type Props = {
  submissionId: string
  readOnly: boolean
  periodClosed: boolean
  onFinalized?: () => void
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  return 'Không thể hoàn tất thao tác. Hãy thử lại.'
}

function statusLabel(status: TeacherCriterionStatus): string {
  if (status === 'RECORDED') return 'Đã ghi nhận'
  if (status === 'NEEDS_SUPPLEMENTATION') return 'Cần bổ sung'
  return 'Chưa xác định'
}

export function NotebookSubmissionReviewPanel({ submissionId, readOnly, periodClosed, onFinalized }: Props) {
  const [review, setReview] = useState<TeacherNotebookSubmissionReview | null>(null)
  const [results, setResults] = useState<Record<string, { status: TeacherCriterionStatus; note: string }>>({})
  const [comment, setComment] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [selectedFileId, setSelectedFileId] = useState('')
  const [previewUrl, setPreviewUrl] = useState('')
  const [isPreviewLoading, setIsPreviewLoading] = useState(false)
  const submissionIdRef = useRef(submissionId)
  const loadedReviewSubmissionIdRef = useRef('')
  const reviewRequestRef = useRef({ requestId: 0, submissionId })
  const editedCriterionIdsRef = useRef(new Set<string>())
  const previewUrlRef = useRef('')

  const replacePreviewUrl = useCallback((nextUrl: string) => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    previewUrlRef.current = nextUrl
    setPreviewUrl(nextUrl)
  }, [])

  const loadReview = useCallback(async (preserveDraft = false, silent = false) => {
    const requestId = reviewRequestRef.current.requestId + 1
    reviewRequestRef.current = { requestId, submissionId }
    if (!silent) setIsLoading(true)
    setError('')
    try {
      const nextReview = await teacherNotebookChecksApi.getReview(submissionId)
      if (!isCurrentReviewRequest(reviewRequestRef.current, requestId, submissionId)) return
      loadedReviewSubmissionIdRef.current = submissionId
      setReview(nextReview)
      if (!preserveDraft) {
        const draft = buildTeacherReviewDraft(nextReview)
        setComment(draft.comment)
        setResults(draft.results)
      } else {
        setResults((current) => buildTeacherReviewDraft(
          nextReview,
          { comment: '', results: current },
          editedCriterionIdsRef.current,
        ).results)
        if (nextReview.assessment) setComment(nextReview.assessment.teacherComment ?? '')
      }
    } catch (loadError) {
      if (isCurrentReviewRequest(reviewRequestRef.current, requestId, submissionId)) {
        setError(errorMessage(loadError))
      }
    } finally {
      if (isCurrentReviewRequest(reviewRequestRef.current, requestId, submissionId)) {
        if (!silent) setIsLoading(false)
      }
    }
  }, [submissionId])

  useEffect(() => {
    submissionIdRef.current = submissionId
    loadedReviewSubmissionIdRef.current = ''
    setReview(null)
    setResults({})
    editedCriterionIdsRef.current = new Set()
    setComment('')
    setIsAnalyzing(false)
    setIsSaving(false)
    setIsPreviewLoading(false)
    setNotice('')
    setError('')
    setSelectedFileId('')
    replacePreviewUrl('')
    void loadReview()
  }, [loadReview, replacePreviewUrl, submissionId])

  useEffect(() => () => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
  }, [])

  const isFinalized = review?.status === 'FINALIZED' || Boolean(review?.assessment)
  const statusText = useMemo(() => {
    if (!review) return ''
    if (review.processingStatus === 'PROCESSING') return 'AI đang phân tích...'
    if (review.processingStatus === 'PROCESSED') return 'Đã có bản nháp AI'
    if (review.processingStatus === 'FAILED') return 'AI phân tích thất bại; có thể chấm thủ công'
    return 'AI đang chờ xử lý...'
  }, [review])

  useEffect(() => {
    if (!review || isFinalized) return
    const waitingForAi = review.processingStatus === 'PENDING' || review.processingStatus === 'PROCESSING'
    if (!waitingForAi && review.status !== 'CURRENT') return
    const timer = window.setTimeout(() => void loadReview(true, true), waitingForAi ? 2_000 : 8_000)
    return () => window.clearTimeout(timer)
  }, [isFinalized, loadReview, review])

  useEffect(() => {
    if (periodClosed && review?.status === 'CURRENT') void loadReview(true, true)
  }, [loadReview, periodClosed, review?.status])

  async function openFile(fileId: string) {
    try {
      const result = await teacherNotebookChecksApi.downloadSubmissionFile(submissionId, fileId)
      const url = URL.createObjectURL(result.blob)
      window.open(url, '_blank', 'noopener,noreferrer')
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (fileError) {
      setError(errorMessage(fileError))
    }
  }

  const previewFile = useCallback(async (fileId: string) => {
    const targetSubmissionId = submissionId
    setSelectedFileId(fileId)
    setIsPreviewLoading(true)
    setError('')
    try {
      const result = await teacherNotebookChecksApi.downloadSubmissionFile(targetSubmissionId, fileId)
      const nextUrl = URL.createObjectURL(result.blob)
      if (submissionIdRef.current !== targetSubmissionId) {
        URL.revokeObjectURL(nextUrl)
        return
      }
      replacePreviewUrl(nextUrl)
    } catch (fileError) {
      if (submissionIdRef.current === targetSubmissionId) setError(errorMessage(fileError))
    } finally {
      if (submissionIdRef.current === targetSubmissionId) setIsPreviewLoading(false)
    }
  }, [replacePreviewUrl, submissionId])

  useEffect(() => {
    const firstFileId = review?.files[0]?.id
    if (loadedReviewSubmissionIdRef.current === submissionId && firstFileId && !selectedFileId) {
      void previewFile(firstFileId)
    }
  }, [previewFile, review?.files, selectedFileId, submissionId])

  async function runAnalysis() {
    const targetSubmissionId = submissionId
    setIsAnalyzing(true)
    setError('')
    setNotice('')
    try {
      const result = await teacherNotebookChecksApi.retryAnalysis(targetSubmissionId)
      if (submissionIdRef.current !== targetSubmissionId) return
      if (result.status === 'UNAVAILABLE' || result.status === 'FAILED') {
        setNotice(result.message ?? 'AI chưa thể phân tích; giáo viên có thể chấm thủ công.')
      } else {
        setNotice('Đã tạo bản nháp AI. Hãy kiểm tra trước khi chốt.')
      }
      await loadReview(true)
    } catch (analysisError) {
      if (submissionIdRef.current === targetSubmissionId) setError(errorMessage(analysisError))
    } finally {
      if (submissionIdRef.current === targetSubmissionId) setIsAnalyzing(false)
    }
  }

  function updateResult(criterionId: string, patch: Partial<{ status: TeacherCriterionStatus; note: string }>) {
    editedCriterionIdsRef.current.add(criterionId)
    setResults((current) => ({
      ...current,
      [criterionId]: { ...current[criterionId], ...patch },
    }))
  }

  async function finalize() {
    if (!review || isFinalized) return
    const targetSubmissionId = submissionId
    setIsSaving(true)
    setError('')
    try {
      await teacherNotebookChecksApi.finalize(targetSubmissionId, {
        results: review.criteria.map((criterion) => ({
          criterionId: criterion.id,
          status: results[criterion.id]?.status ?? 'UNDETERMINED',
          note: results[criterion.id]?.note.trim() || null,
        })),
        teacherComment: comment.trim() || null,
      })
      if (submissionIdRef.current !== targetSubmissionId) return
      setNotice('Đã chốt kết quả kiểm tra vở.')
      await loadReview()
      onFinalized?.()
    } catch (finalizeError) {
      if (submissionIdRef.current === targetSubmissionId) setError(errorMessage(finalizeError))
    } finally {
      if (submissionIdRef.current === targetSubmissionId) setIsSaving(false)
    }
  }

  if (isLoading) return <div className="tn-review"><p>Đang tải bài nộp...</p></div>
  if (error && !review) return <div className="tn-review"><p className="ta-error" role="alert">{error}</p><button type="button" className="ta-secondary" onClick={() => void loadReview()}><RotateCcw size={14} /> Thử lại</button></div>
  if (!review) return null

  return (
    <section className="tn-review" aria-labelledby="tn-review-title">
      <header className="tn-review-header">
        <div>
          <span className="tn-review-period">Đợt {review.periodNo} · {review.files.length} ảnh bài nộp</span>
          <h3 id="tn-review-title">{review.studentName}</h3>
          <p>{review.username} · Nộp lúc {formatVietnamDateTime(review.submittedAt)}</p>
        </div>
        <strong className={`tn-review-state${isFinalized ? ' is-finalized' : ''}`}>{isFinalized ? 'Đã chốt kết quả' : submissionStatusLabel(review.status)}</strong>
      </header>

      <div className="tn-review-desk">
        <aside className="tn-review-evidence" aria-labelledby="tn-evidence-title">
          <div className="tn-review-files">
            <h4 id="tn-evidence-title">Ảnh bài nộp</h4>
            <p className="tn-help">Chọn ảnh để đối chiếu với từng tiêu chí.</p>
            {review.files.length === 0 && <p className="tn-empty">Bài nộp chưa có file ảnh.</p>}
            <div className="tn-review-file-actions">
              {review.files.map((file) => <button type="button" className={`tn-file-button${selectedFileId === file.id ? ' is-selected' : ''}`} key={file.id} onClick={() => void previewFile(file.id)}><FileImage size={15} /> Xem ảnh {file.sortOrder}</button>)}
            </div>
            {isPreviewLoading && <div className="tn-evidence-preview is-loading" aria-busy="true">Đang tải ảnh riêng tư...</div>}
            {!isPreviewLoading && previewUrl && <figure className="tn-evidence-preview"><img src={previewUrl} alt="Ảnh bài nộp đang xem" /><figcaption><button type="button" className="tn-file-button" onClick={() => void openFile(selectedFileId)}><ExternalLink size={14} /> Mở ảnh trong tab mới</button></figcaption></figure>}
          </div>

          <div className="tn-ai-review">
            <div><span className="tn-ai-review-label">Bản nháp AI</span><p>{statusText}</p></div>
            {!readOnly && !isFinalized && review.processingStatus === 'FAILED' && <button type="button" className="ta-secondary" disabled={isAnalyzing || review.status !== 'LOCKED'} onClick={() => void runAnalysis()}>{isAnalyzing ? 'Đang xếp hàng...' : 'Phân tích lại'}</button>}
          </div>
          {!readOnly && review.status === 'CURRENT' && review.processingStatus === 'FAILED' && <p className="tn-help">Có thể chấm thủ công ngay; muốn phân tích lại bằng AI thì cần đóng đợt nộp trước.</p>}
          {review.aiDraft?.ocrText && <details className="tn-ocr"><summary>Xem bản chép AI</summary><pre>{review.aiDraft.ocrText}</pre></details>}
          {notice && <p className="ta-success" role="status">{notice}</p>}
          {error && <p className="ta-error" role="alert">{error}</p>}
        </aside>

        <div className="tn-review-assessment">
      <div className="tn-result-list">
        <div className="tn-assessment-heading"><h4>Đánh giá theo tiêu chí</h4><span>{review.criteria.length} tiêu chí · Giáo viên xác nhận</span></div>
        {review.criteria.map((criterion, index) => {
          const result = results[criterion.id] ?? { status: 'UNDETERMINED' as TeacherCriterionStatus, note: '' }
          const aiSuggestion = review.aiDraft?.suggestions.find((item) => item.criterionId === criterion.id)
          return (
            <fieldset className="tn-result-row" key={criterion.id}>
              <legend>{index + 1}. {criterion.content}</legend>
              {aiSuggestion && <div className="tn-ai-suggestion"><strong>AI đề xuất: {statusLabel(aiSuggestion.status)}</strong>{aiSuggestion.note && <span>{aiSuggestion.note}</span>}{aiSuggestion.evidence && <span>Bằng chứng: {aiSuggestion.evidence}</span>}</div>}
              <label>Trạng thái<select value={result.status} disabled={readOnly || isFinalized} onChange={(event) => updateResult(criterion.id, { status: event.target.value as TeacherCriterionStatus })}><option value="RECORDED">{statusLabel('RECORDED')}</option><option value="NEEDS_SUPPLEMENTATION">{statusLabel('NEEDS_SUPPLEMENTATION')}</option><option value="UNDETERMINED">{statusLabel('UNDETERMINED')}</option></select></label>
              <label>Ghi chú<textarea rows={2} value={result.note} disabled={readOnly || isFinalized} onChange={(event) => updateResult(criterion.id, { note: event.target.value })} /></label>
            </fieldset>
          )
        })}
      </div>

      <label className="tn-comment">Nhận xét chung<textarea rows={3} value={comment} disabled={readOnly || isFinalized} onChange={(event) => setComment(event.target.value)} /></label>
      {!readOnly && review.status === 'CURRENT' && <p className="tn-help" role="status">Đợt nộp vẫn đang mở. Cần <a href="#tn-periods">đóng đợt nộp</a> để khóa bài của học sinh trước khi chốt kết quả.</p>}
      {!readOnly && !isFinalized && <div className="tn-review-actions"><span>Kiểm tra trạng thái và ghi chú trước khi chốt.</span><button type="button" className="ta-primary" disabled={isSaving || review.status !== 'LOCKED'} onClick={() => void finalize()}>{isSaving ? 'Đang chốt...' : 'Chốt kết quả'}</button></div>}
        </div>
      </div>
    </section>
  )
}
