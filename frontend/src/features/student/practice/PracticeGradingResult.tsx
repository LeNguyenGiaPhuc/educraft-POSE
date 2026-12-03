import { StudentSourceLink } from '../sources/StudentSourceDialog'
import { BookOpen, RefreshCw, Sparkles } from 'lucide-react'
import type { StudentPracticeSessionView } from '../../../lib/api/student'

export function PracticeGradingResult({ session, onRetry, retrying = false }: { session: StudentPracticeSessionView; onRetry: () => void; retrying?: boolean }) {
  const waiting = session.status === 'PENDING' || session.status === 'PROCESSING'
  const quiz = session.exerciseType === 'QUIZ'
  let statusLabel = quiz ? 'Kết quả trắc nghiệm' : 'Đã có kết quả chấm AI'
  if (waiting) statusLabel = quiz ? 'Đang xử lý kết quả' : 'AI đang chấm bài'
  if (session.status === 'FAILED') statusLabel = quiz ? 'Chấm bài chưa hoàn tất' : 'AI chấm bài chưa hoàn tất'
  return <section className="practice-grading-result" aria-live="polite">
    <div className={`practice-grading-banner is-${session.status.toLowerCase()}`}>
      <span><Sparkles size={17} /> {statusLabel}</span>
      {!quiz && session.status === 'FAILED' && session.canRetry !== false && <button type="button" className="student-secondary-action" onClick={onRetry} disabled={retrying}><RefreshCw size={15} /> {retrying ? 'Đang xếp lại chấm…' : 'Chấm lại bằng AI'}</button>}
    </div>
    {session.status === 'GRADED' && <p className="practice-total-score">Tổng điểm: <strong>{session.totalScore ?? 0}</strong></p>}
    {waiting && <p className="student-notice">Kết quả sẽ tự cập nhật khi AI hoàn tất.</p>}
    <div className="practice-result-list">{session.questions.map((question, index) => <article className="practice-result-question" key={question.id}>
      <h3>Câu {index + 1}. {question.prompt}</h3>
      {quiz && Array.isArray(question.options) && <ul className="practice-review-options">
        {question.options.filter((option): option is string => typeof option === 'string').map((option) => <li key={option}>
          <span>{option}</span>
          {option === question.answer && <strong>Em đã chọn</strong>}
          {option === question.correctAnswer && <strong>Đáp án đúng</strong>}
        </li>)}
      </ul>}
      {quiz && session.status === 'GRADED' && question.correctAnswer && <p>{question.answer === question.correctAnswer ? 'Chính xác' : 'Chưa đúng'}</p>}
      <p className="practice-submitted-answer"><strong>Bài làm:</strong> {question.answer || 'Chưa có câu trả lời'}</p>
      {session.status === 'GRADED' && <p><strong>Điểm:</strong> {question.earnedPoints ?? 0} / {question.maxPoints}</p>}
      {question.feedback && <p className="practice-feedback"><strong>Nhận xét:</strong> {question.feedback}</p>}
      {question.citations.length > 0 && <div className="practice-citations"><BookOpen size={15} />{question.citations.map((citation) => <StudentSourceLink key={`${question.id}-${citation.segmentId}`} segmentId={citation.segmentId}>Nguồn: {citation.position}</StudentSourceLink>)}</div>}
    </article>)}</div>
  </section>
}
