import { useState, type FormEvent } from 'react'
import { Link, useLocation } from 'react-router'
import { studentApi } from '../../../lib/api/student'
import type { AssignedExercise } from './activityTypes'

export function ExerciseWork({ activity, readOnly }: { activity: AssignedExercise; readOnly: boolean }) {
  const { search } = useLocation()
  const resultQuery = new URLSearchParams(search)
  resultQuery.set('view', 'results')
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [submittedAnswers, setSubmittedAnswers] = useState<Record<string, string>>(activity.submittedAnswers ?? {})
  const [message, setMessage] = useState('')
  const [submitted, setSubmitted] = useState(activity.submitted)
  const [gradingStatus, setGradingStatus] = useState(activity.grading)
  const [sending, setSending] = useState(false)
  const canAnswer = activity.state === 'OPEN' && !activity.submitted && !readOnly

  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (activity.questions.some((question) => !answers[question.id]?.trim())) {
      setMessage('Bạn cần trả lời tất cả câu hỏi trước khi xem trước bài làm.')
      return
    }
    setMessage('Bài làm đã đủ câu trả lời để xem trước. Chưa có câu trả lời nào được nộp hoặc chấm.')
  }

  async function submitAnswers() {
    if (activity.questions.some((question) => !answers[question.id]?.trim())) {
      setMessage('Bạn cần trả lời tất cả câu hỏi trước khi nộp bài.')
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
      setMessage(error instanceof Error ? error.message : 'Không thể nộp bài. Câu trả lời vẫn còn trên màn hình.')
    } finally {
      setSending(false)
    }
  }

  if (submitted) return <section className="panel sa-work">
    <h2>{activity.title}</h2>
    <p className="student-notice">Bài đã nộp một lần. Câu trả lời mẫu bên dưới được giữ nguyên; hệ thống không tạo lượt nộp thứ hai.</p>
    {activity.questions.map((question) => <div className="sa-answer" key={question.id}><strong>{question.prompt}</strong><p>{submittedAnswers[question.id] ?? 'Chưa có câu trả lời được lưu.'}</p></div>)}
    <p className="student-notice">{gradingStatus === 'GRADED' ? 'Đã chấm thành công. Xem điểm và giải thích trong mục Kết quả.' : gradingStatus === 'FAILED' ? 'Chấm bài gặp lỗi. Bài làm được giữ lại để xử lý tiếp; chưa có điểm.' : 'Đang chấm bài. Bài làm đã được giữ lại; chưa có điểm.'}</p>
    {message && <p className="student-notice" role="status">{message}</p>}
    <Link className="student-action" to={`/student/activities?${resultQuery}`}>Xem kết quả</Link>
  </section>

  return <section className="panel sa-work"><h2>{activity.title}</h2><p>{activity.kind === 'QUIZ' ? 'Quiz' : 'Tự luận ngắn'} · {activity.questions.length} câu hỏi · {activity.state === 'OPEN' ? 'Đang mở' : 'Đã đóng'}</p>
    {readOnly && <p className="student-notice">Hoạt động thuộc lớp đã học. Bạn chỉ có thể xem lại.</p>}
    <form onSubmit={preview}>
      {activity.questions.map((question, index) => <fieldset className="sa-question" key={question.id} disabled={!canAnswer}>
        <legend>Câu {index + 1}. {question.prompt}</legend><small>Bài học: {question.lesson}</small>
        {activity.kind === 'QUIZ' ? <div className="sa-options">{question.options?.map((option) => <label key={option}><input type="radio" name={question.id} value={option} checked={answers[question.id] === option} onChange={() => { setAnswers((current) => ({ ...current, [question.id]: option })); setMessage('') }} /> {option}</label>)}</div> : <textarea aria-label={`Trả lời câu ${index + 1}`} value={answers[question.id] ?? ''} onChange={(event) => { setAnswers((current) => ({ ...current, [question.id]: event.target.value })); setMessage('') }} placeholder="Nhập câu trả lời của bạn" />}
      </fieldset>)}
      {canAnswer && <div className="student-toolbar"><button type="submit" className="student-action secondary">Kiểm tra bài làm</button><button type="button" className="student-action" onClick={submitAnswers} disabled={sending}>{sending ? 'Đang lưu bài…' : 'Nộp bài'}</button></div>}
      {message && <p className="student-notice" role="status">{message}</p>}
    </form>
  </section>
}
