import { describe, expect, it, vi } from 'vitest';
import { createGeminiStudentTutorProvider } from '../../../../../backend/src/modules/student/student-tutor-ai.provider.js';

const source = { id: 'segment-1', label: 'Bài học · Tài liệu · Trang 1', content: 'Nước bay hơi khi nhận nhiệt lượng từ môi trường xung quanh.' };
const context = { purpose: 'CHAT' as const, subjectName: 'Vật lý' };

function geminiResponse(value: unknown) {
  return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(value) }] } }] }), { status: 200 });
}

describe('Gemini Student Tutor provider', () => {
  it('returns an answer with a verified citation and sends prior turns', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(geminiResponse({ answer_type: 'GROUNDED', answer: 'Nước bay hơi khi nhận nhiệt.', citations: [{ segment_id: source.id }] }));
    const provider = createGeminiStudentTutorProvider({ apiKey: 'test-key', model: 'test-model', timeoutMs: 1000, fetchImpl });

    await expect(provider.answer({ ...context, question: 'Khi nào nước bay hơi?', history: [{ role: 'user', content: 'Em đang học bài.' }], sources: [source] })).resolves.toEqual({
      answerType: 'GROUNDED', answer: 'Nước bay hơi khi nhận nhiệt.', citations: [{ segmentId: source.id, excerpt: source.content }],
    });
    expect(fetchImpl).toHaveBeenCalledOnce();
    expect(JSON.stringify(fetchImpl.mock.calls[0]?.[1]?.body)).toContain('Em đang học bài.');
  });

  it('rejects grounded citations with a segment outside the supplied material', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(geminiResponse({ answer_type: 'GROUNDED', answer: 'Câu trả lời.', citations: [{ segment_id: 'foreign-segment' }] }));
    const provider = createGeminiStudentTutorProvider({ apiKey: 'test-key', model: 'test-model', timeoutMs: 1000, fetchImpl });

    await expect(provider.answer({ ...context, question: 'Câu hỏi', history: [], sources: [source] })).rejects.toMatchObject({ code: 'AI_PROVIDER_INVALID_RESPONSE' });
  });

  it('keeps one citation per source segment when Gemini repeats it', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(geminiResponse({ answer_type: 'GROUNDED', answer: 'Nước bay hơi.', citations: [{ segment_id: source.id }, { segment_id: source.id }] }));
    const provider = createGeminiStudentTutorProvider({ apiKey: 'test-key', model: 'test-model', timeoutMs: 1000, fetchImpl });

    await expect(provider.answer({ ...context, question: 'Khi nào nước bay hơi?', history: [], sources: [source] })).resolves.toEqual({
      answerType: 'GROUNDED', answer: 'Nước bay hơi.', citations: [{ segmentId: source.id, excerpt: source.content }],
    });
  });

  it.each([
    ['GREETING', 'Xin chào! Em có thể hỏi mình về môn Vật lý và các bài học đã được công bố.'],
    ['OUT_OF_SCOPE', 'Câu hỏi này nằm ngoài phạm vi môn Vật lý hiện tại. Em hãy đặt câu hỏi liên quan đến môn học này.'],
    ['INSUFFICIENT_EVIDENCE', 'Học liệu hiện tại chưa đủ thông tin để trả lời câu hỏi này. Em có thể hỏi theo nội dung đã học hoặc trao đổi thêm với giáo viên.'],
  ])('uses backend-owned copy for %s without citations', async (answerType, expected) => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(geminiResponse({ answer_type: answerType, answer: 'Nội dung không được tin cậy từ Gemini.', citations: [] }));
    const provider = createGeminiStudentTutorProvider({ apiKey: 'test-key', model: 'test-model', timeoutMs: 1000, fetchImpl });

    await expect(provider.answer({ ...context, question: 'Xin chào', history: [], sources: [source] })).resolves.toEqual({
      answerType, answer: expected, citations: [],
    });
  });

  it('requires lesson summaries to stay grounded', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(geminiResponse({ answer_type: 'OUT_OF_SCOPE', answer: 'Không liên quan.', citations: [] }));
    const provider = createGeminiStudentTutorProvider({ apiKey: 'test-key', model: 'test-model', timeoutMs: 1000, fetchImpl });

    await expect(provider.answer({ purpose: 'SUMMARY', subjectName: 'Vật lý', question: 'Tóm tắt bài học', history: [], sources: [source] })).rejects.toMatchObject({ code: 'AI_PROVIDER_INVALID_RESPONSE' });
  });

  it('automatically retries one malformed response before surfacing an error', async () => {
    const malformed = new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'not-json' }] } }] }), { status: 200 });
    const fetchImpl = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(malformed)
      .mockResolvedValueOnce(geminiResponse({ answer_type: 'GROUNDED', answer: 'Nước bay hơi khi nhận nhiệt.', citations: [{ segment_id: source.id }] }));
    const provider = createGeminiStudentTutorProvider({ apiKey: 'test-key', model: 'test-model', timeoutMs: 1000, maxRetries: 1, retryBaseDelayMs: 0, fetchImpl });

    await expect(provider.answer({ ...context, question: 'Khi nào nước bay hơi?', history: [], sources: [source] })).resolves.toMatchObject({
      answerType: 'GROUNDED',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
