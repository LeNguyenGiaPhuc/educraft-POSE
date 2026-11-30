import { Sparkles } from 'lucide-react'
import type { TeacherAiDraftResult } from '../../../lib/api/teacher/activities'

type Props = {
  instructions: string
  questionCount: number
  isGenerating: boolean
  result: TeacherAiDraftResult | null
  onInstructionsChange: (value: string) => void
  onQuestionCountChange: (value: number) => void
  onGenerate: () => void
}

export function AiDraftPanel({ instructions, questionCount, isGenerating, result, onInstructionsChange, onQuestionCountChange, onGenerate }: Props) {
  return (
    <section className="ta-ai-panel" aria-label="Gợi ý câu hỏi bằng AI">
      <div className="ta-ai-panel-heading">
        <span className="ta-ai-panel-icon"><Sparkles size={21} aria-hidden="true" /></span>
        <div><strong>AI gợi ý câu hỏi</strong><p>Từ bài học đã công bố. Bạn có thể sửa từng câu trước khi công bố.</p></div>
      </div>
      <div className="ta-ai-panel-controls">
        <label>Yêu cầu cho AI
          <textarea value={instructions} maxLength={1000} rows={3} onChange={(event) => onInstructionsChange(event.target.value)} placeholder="Ví dụ: Tập trung vào các mốc thời gian quan trọng" />
        </label>
        <label>Số câu
          <input type="number" min={1} max={20} value={questionCount} onChange={(event) => onQuestionCountChange(event.target.valueAsNumber || 1)} />
        </label>
        <button type="button" className="ta-secondary" onClick={onGenerate} disabled={isGenerating}>{isGenerating ? 'Đang tạo...' : 'Tạo bản nháp'}</button>
      </div>
      {result?.status === 'READY' && <p className="ta-ai-ready" role="status"><strong>Gợi ý chưa công bố</strong> · Đã tạo {result.questions.length} câu. Hãy kiểm tra nội dung bên dưới.</p>}
      {result?.status !== 'READY' && result?.message && <p className="ta-error" role="alert">{result.message} Bạn có thể nhập câu hỏi thủ công.</p>}
    </section>
  )
}
