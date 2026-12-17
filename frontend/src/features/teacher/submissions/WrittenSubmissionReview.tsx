import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, RotateCcw, Sparkles } from 'lucide-react'
import { ApiError } from '../../../lib/api/client'
import {
  teacherWrittenGradingApi,
  type WrittenSubmissionReview as WrittenReview,
} from '../../../lib/api/teacher/writtenGrading'
import {
  buildWrittenReviewDraft,
  canRetryWrittenAnalysis,
  shouldApplyWrittenReviewDraft,
  shouldPollWrittenReview,
} from './writtenReviewState'

type Props = {
  submissionId: string
  readOnly: boolean
  onFinalized?: () => void
}

type AnswerDraft = Record<string, { earnedPoints: number; feedback: string }>

function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.message : 'Không thể hoàn tất thao tác. Hãy thử lại.'
}

function manualReason(value: string) {
  if (value === 'MISSING_CRITERIA') return 'Câu hỏi chưa có tiêu chí chấm.'
  if (value === 'MISSING_SOURCE') return 'Câu hỏi chưa có nguồn học liệu hợp lệ.'
  return value
}

export function WrittenSubmissionReview({ submissionId, readOnly, onFinalized }: Props) {
  const [review, setReview] = useState<WrittenReview | null>(null)
  const [answers, setAnswers] = useState<AnswerDraft>({})
  const [comment, setComment] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [isRetrying, setIsRetrying] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const hasLocalEdits = useRef(false)

  const load = useCallback(async (silent = false, preserveDraft = false) => {
    if (!silent) setIsLoading(true)
    try {
      const next = await teacherWrittenGradingApi.getReview(submissionId)
      setReview(next)
      if (shouldApplyWrittenReviewDraft(next, preserveDraft, hasLocalEdits.current)) {
        setAnswers(buildWrittenReviewDraft(next))
        setComment(next.teacherComment)
      }
      setError('')
    } catch (loadError) {
      setError(errorMessage(loadError))
    } finally {
      if (!silent) setIsLoading(false)
    }
  }, [submissionId])

  useEffect(() => {
    hasLocalEdits.current = false
    const timer = window.setTimeout(() => void load(), 0)
    return () => window.clearTimeout(timer)
  }, [load])

  useEffect(() => {
    if (!review || !shouldPollWrittenReview(review)) return
    const timer = window.setTimeout(() => void load(true, true), 2_000)
    return () => window.clearTimeout(timer)
  }, [load, review])

  const finalized = review?.gradingStatus === 'GRADED'
  const draftLabel = useMemo(() => {
    if (!review?.aiDraft) return 'Chưa có bản nháp AI'
    if (review.aiDraft.status === 'PENDING') return 'Đang chờ AI chấm'
    if (review.aiDraft.status === 'PROCESSING') return 'AI đang chấm bài'
    if (review.aiDraft.status === 'FAILED') return 'AI chấm thất bại · giáo viên vẫn có thể chấm thủ công'
    return 'Gợi ý chấm AI đã sẵn sàng'
  }, [review])

  async function retry() {
    setIsRetrying(true); setError(''); setNotice('')
    try {
      await teacherWrittenGradingApi.retry(submissionId)
      setNotice('Đã xếp lại tác vụ chấm AI.')
      await load(true, true)
    } catch (retryError) { setError(errorMessage(retryError)) }
    finally { setIsRetrying(false) }
  }

  async function finalize() {
    if (!review || finalized) return
    setIsSaving(true); setError(''); setNotice('')
    try {
      await teacherWrittenGradingApi.finalize(submissionId, {
        answers: review.answers.map((answer) => ({
          answerId: answer.id,
          earnedPoints: answers[answer.id]?.earnedPoints ?? 0,
          feedback: answers[answer.id]?.feedback.trim() ?? '',
        })),
        teacherComment: comment.trim() || undefined,
      })
      setNotice('Đã chốt kết quả bài tự luận.')
      await load()
      onFinalized?.()
    } catch (saveError) { setError(errorMessage(saveError)) }
    finally { setIsSaving(false) }
  }

  if (isLoading) return <div className="ts-detail-empty" role="status">Đang tải bài tự luận...</div>
  if (!review) return <div className="ts-detail-empty ts-error"><AlertCircle size={20} /><p>{error}</p></div>

  return <div className="ts-detail ts-written-review">
    <header className="ts-review-heading"><div><span>Bài tự luận · {review.answers.length} câu</span><h2>{review.student.fullName}</h2></div><strong>{finalized ? `${review.totalScore ?? 0} điểm · Đã chốt` : 'Chưa chốt điểm'}</strong></header>
    <div className="ts-ai-draft-status" role="status"><Sparkles size={18} /><span>{draftLabel}</span>{canRetryWrittenAnalysis(review) && !readOnly && <button type="button" onClick={() => void retry()} disabled={isRetrying}><RotateCcw size={14} /> {isRetrying ? 'Đang xếp hàng...' : 'Chấm lại bằng AI'}</button>}</div>
    <div className="ts-answer-list">
      {review.answers.map((answer, index) => {
        const suggestion = review.aiDraft?.suggestions.find((item) => item.answerId === answer.id)
        return <article key={answer.id}>
          <h3>Câu {index + 1}. {answer.question.prompt}</h3>
          <div className="ts-answer-review-grid"><div className="ts-answer-evidence"><span className="ts-answer-label">Bài làm của học sinh</span><p>{answer.answer || 'Học sinh chưa nhập câu trả lời.'}</p>
          {suggestion?.status === 'MANUAL_REQUIRED' && <p className="ts-manual-required">Cần giáo viên chấm thủ công · {manualReason(suggestion.feedback)}</p>}
          {suggestion?.status === 'READY' && suggestion.evidence && <p className="ts-explanation"><strong>Bằng chứng AI:</strong> {suggestion.evidence}</p>}</div>
          <div className="ts-written-fields"><span className="ts-answer-label">Đánh giá của giáo viên</span>
            <label>Điểm (tối đa {answer.question.maxPoints})<input type="number" min="0" max={answer.question.maxPoints} step="0.25" value={answers[answer.id]?.earnedPoints ?? 0} disabled={readOnly || finalized} onChange={(event) => { hasLocalEdits.current = true; setAnswers((current) => ({ ...current, [answer.id]: { ...current[answer.id], earnedPoints: Number(event.target.value) } })) }} /></label>
            <label>Phản hồi<textarea rows={3} value={answers[answer.id]?.feedback ?? ''} disabled={readOnly || finalized} onChange={(event) => { hasLocalEdits.current = true; setAnswers((current) => ({ ...current, [answer.id]: { ...current[answer.id], feedback: event.target.value } })) }} /></label>
          </div></div>
        </article>
      })}
    </div>
    <label className="ts-written-comment">Nhận xét chung<textarea rows={3} value={comment} disabled={readOnly || finalized} onChange={(event) => { hasLocalEdits.current = true; setComment(event.target.value) }} /></label>
    {error && <p className="ts-error" role="alert">{error}</p>}
    {notice && <p className="ts-notice" role="status">{notice}</p>}
    {!readOnly && !finalized && <div className="ts-review-actions"><span>Điểm và phản hồi sẽ hiển thị cho học sinh sau khi chốt.</span><button type="button" className="ta-primary" onClick={() => void finalize()} disabled={isSaving}>{isSaving ? 'Đang chốt...' : 'Chốt kết quả'}</button></div>}
  </div>
}
