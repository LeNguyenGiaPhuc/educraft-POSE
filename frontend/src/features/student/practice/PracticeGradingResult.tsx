import { BookOpen, RefreshCw, Sparkles } from 'lucide-react'
import type { StudentPracticeSessionView } from '../../../lib/api/student'

export function PracticeGradingResult({ session, onRetry }: { session: StudentPracticeSessionView; onRetry: () => void }) {
  const waiting = session.status === 'PENDING' || session.status === 'PROCESSING'
  return <section className="practice-grading-result" aria-live="polite">
    <div className={`practice-grading-banner is-${session.status.toLowerCase()}`}>
      <span><Sparkles size={17} /> {waiting ? 'AI đang chấm bài' : session.status === 'GRADED' ? 'Đã có kết quả chấm AI' : 'AI chấm bài chưa hoàn tất'}</span>
      {session.status === 'FAILED' && <button type="button" className="student-secondary-action" onClick={onRetry}><RefreshCw size={15} /> Chấm lại bằng AI</button>}
    </div>
    {session.status === 'GRADED' && <p className="practice-total-score">Tổng điểm: <strong>{session.totalScore ?? 0}</strong></p>}
    {waiting && <p className="student-notice">Kết quả sẽ tự cập nhật khi AI hoàn tất.</p>}
    <div className="practice-result-list">{session.questions.map((question, index) => <article className="practice-result-question" key={question.id}>
      <h3>Câu {index + 1}. {question.prompt}</h3>
      <p className="practice-submitted-answer"><strong>Bài làm:</strong> {question.answer || 'Chưa có câu trả lời'}</p>
      {session.status === 'GRADED' && <p><strong>Điểm:</strong> {question.earnedPoints ?? 0} / {question.maxPoints}</p>}
      {question.feedback && <p className="practice-feedback"><strong>Nhận xét:</strong> {question.feedback}</p>}
      {question.citations.length > 0 && <div className="practice-citations"><BookOpen size={15} />{question.citations.map((citation) => <span key={`${question.id}-${citation.segmentId}`}>Nguồn: {citation.position}</span>)}</div>}
    </article>)}</div>
  </section>
}
