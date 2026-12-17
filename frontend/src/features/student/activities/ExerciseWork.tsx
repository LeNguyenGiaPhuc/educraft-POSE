import { useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import { studentApi } from '../../../lib/api/student'
import type { AssignedExercise } from './activityTypes'

export function ExerciseWork({ activity, readOnly }: { activity: AssignedExercise; readOnly: boolean }) {
  const [params, setParams] = useSearchParams()
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [submittedAnswers, setSubmittedAnswers] = useState<Record<string, string>>(activity.submittedAnswers ?? {})
  const [message, setMessage] = useState('')
  const [submitted, setSubmitted] = useState(activity.submitted)
  const [gradingStatus, setGradingStatus] = useState(activity.grading)
  const [sending, setSending] = useState(false)
  const canAnswer = activity.state === 'OPEN' && !activity.submitted && !readOnly

  function openResultsTab() {
    const next = new URLSearchParams(params)
    next.set('view', 'results')
    next.delete('activity')
    setParams(next)
  }

  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (activity.questions.some((question) => !answers[question.id]?.trim())) {
      setMessage('Em cần trả lời tất cả câu hỏi trước khi kiểm tra.')
      return
    }
    setMessage('Đã kiểm tra: tất cả câu hỏi đều đã có câu trả lời.')
  }

  async function submitAnswers() {
    if (activity.questions.some((question) => !answers[question.id]?.trim())) {
      setMessage('Em cần trả lời tất cả câu hỏi trước khi nộp bài.')
      return
    }
    setSending(true)
    setMessage('')
    try {
      const result = await studentApi.submitExercise(activity.id, activity.questions.map((question) => ({
        questionId: question.id,
        answer: answers[question.id].trim(),
      })))
      setSubmitted(true)
      setSubmittedAnswers(Object.fromEntries(activity.questions.map((question) => [question.id, answers[question.id].trim()])))
      setGradingStatus(result.gradingStatus as AssignedExercise['grading'])
      setMessage(result.message)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thể nộp bài. Bài làm của em vẫn được giữ trên màn hình.')
    } finally {
      setSending(false)
    }
  }

  if (submitted) {
    return (
      <section className="panel sa-work">
        <div className="sa-work-header">
          <div>
            <h2>{activity.title}</h2>
            <p className="student-muted">
              {activity.kind === 'QUIZ' ? 'Trắc nghiệm' : 'Tự luận ngắn'} · {activity.questions.length} câu · Đã nộp bài
            </p>
          </div>
          <span className={`student-badge ${gradingStatus === 'GRADED' ? '' : gradingStatus === 'FAILED' ? 'warning' : 'muted'}`}>
            {gradingStatus === 'GRADED' ? 'Đã có điểm' : gradingStatus === 'FAILED' ? 'Chấm gặp lỗi' : 'Đang chờ chấm'}
          </span>
        </div>

        <p className="student-notice" role="status">
          {gradingStatus === 'GRADED'
            ? 'Bài đã được chấm. Xem điểm chi tiết và giải thích ở mục Kết quả.'
            : gradingStatus === 'FAILED'
              ? 'Bài làm của em đã được lưu an toàn, hiện đang chờ xử lý chấm lại.'
              : 'Bài làm đã được lưu; hệ thống đang chấm và cập nhật kết quả.'}
        </p>

        <div className="sa-submitted-list">
          {activity.questions.map((question, index) => (
            <div className="sa-answer" key={question.id}>
              <strong>Câu {index + 1}. {question.prompt}</strong>
              <p>{submittedAnswers[question.id] ?? 'Chưa có câu trả lời được lưu.'}</p>
            </div>
          ))}
        </div>

        {message && <p className="student-notice" role="status">{message}</p>}
        <button type="button" className="student-action" onClick={openResultsTab}>
          Xem ở mục Kết quả
        </button>
      </section>
    )
  }

  return (
    <section className="panel sa-work">
      <div className="sa-work-header">
        <div>
          <h2>{activity.title}</h2>
          <p className="student-muted">
            {activity.kind === 'QUIZ' ? 'Trắc nghiệm' : 'Tự luận ngắn'} · {activity.questions.length} câu · {activity.state === 'OPEN' ? 'Đang mở' : 'Đã đóng'}
          </p>
        </div>
      </div>

      {readOnly && <p className="student-notice">Hoạt động thuộc lớp đã học; chỉ cho phép xem lại.</p>}

      <form onSubmit={preview}>
        {activity.questions.map((question, index) => (
          <fieldset className="sa-question" key={question.id} disabled={!canAnswer}>
            <legend>Câu {index + 1}. {question.prompt}</legend>
            <small>Bài học: {question.lesson}</small>
            {activity.kind === 'QUIZ' ? (
              <div className="sa-options">
                {question.options?.map((option) => (
                  <label key={option} className={answers[question.id] === option ? 'is-checked' : ''}>
                    <input
                      type="radio"
                      name={question.id}
                      value={option}
                      checked={answers[question.id] === option}
                      onChange={() => {
                        setAnswers((current) => ({ ...current, [question.id]: option }))
                        setMessage('')
                      }}
                    />
                    <span>{option}</span>
                  </label>
                ))}
              </div>
            ) : (
              <textarea
                aria-label={`Trả lời câu ${index + 1}`}
                value={answers[question.id] ?? ''}
                onChange={(event) => {
                  setAnswers((current) => ({ ...current, [question.id]: event.target.value }))
                  setMessage('')
                }}
                placeholder="Nhập câu trả lời của em…"
              />
            )}
          </fieldset>
        ))}

        {canAnswer && (
          <div className="student-toolbar">
            <button type="submit" className="student-action secondary">Kiểm tra bài làm</button>
            <button type="button" className="student-action" onClick={submitAnswers} disabled={sending}>
              {sending ? 'Đang lưu bài…' : 'Nộp bài'}
            </button>
          </div>
        )}
        {message && <p className="student-notice" role="status">{message}</p>}
      </form>
    </section>
  )
}
