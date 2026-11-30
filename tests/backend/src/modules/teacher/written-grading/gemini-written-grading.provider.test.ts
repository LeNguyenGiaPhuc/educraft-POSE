import { describe, expect, it, vi } from 'vitest';
import { createGeminiWrittenGradingProvider } from '../../../../../../backend/src/modules/teacher/written-grading/gemini-written-grading.provider.js';

const answer = {
  answerId: 'answer-1',
  questionId: 'question-1',
  prompt: 'Vì sao nhà Trần thành lập?',
  answer: 'Nhà Trần thay nhà Lý.',
  maxPoints: 4,
  markingCriteria: 'Nêu đúng bối cảnh và sự kiện.',
  segments: [{ id: 'segment-1', content: 'Cuối thời Lý...', positionLabel: 'Trang 1' }],
};

function response(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: vi.fn().mockResolvedValue(body),
  } as unknown as Response;
}

function geminiBody(payload: unknown) {
  return { candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] };
}

describe('Gemini written grading provider', () => {
  it('constrains Gemini to the grading contract and sends normalized input', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response(geminiBody({ suggestions: [{
      answer_id: 'answer-1',
      question_id: 'question-1',
      suggested_points: 3.5,
      feedback: 'Còn thiếu bối cảnh.',
      evidence: 'Học sinh nêu việc thay triều đại.',
      citations: [{ segment_id: 'segment-1', excerpt: 'Cuối thời Lý' }],
    }] })));
    const provider = createGeminiWrittenGradingProvider({
      apiKey: 'key', model: 'model', timeoutMs: 1000, fetchImpl,
    });

    await provider.grade({ answers: [answer] });

    const request = fetchImpl.mock.calls[0]?.[1] as RequestInit;
    const body = JSON.parse(String(request.body));
    expect(body.generationConfig.responseSchema).toMatchObject({
      type: 'OBJECT',
      required: ['suggestions'],
      properties: {
        suggestions: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            required: [
              'answer_id',
              'question_id',
              'suggested_points',
              'feedback',
              'evidence',
              'citations',
            ],
          },
        },
      },
    });
    expect(JSON.parse(body.contents[0].parts[0].text)).toEqual({
      answers: [{
        answer_id: 'answer-1',
        question_id: 'question-1',
        prompt: 'Vì sao nhà Trần thành lập?',
        student_answer: 'Nhà Trần thay nhà Lý.',
        max_points: 4,
        marking_criteria: 'Nêu đúng bối cảnh và sự kiện.',
        source_segments: [{
          segment_id: 'segment-1',
          content: 'Cuối thời Lý...',
          position_label: 'Trang 1',
        }],
      }],
    });
  });

  it('maps a valid structured response', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response(geminiBody({ suggestions: [{
      answer_id: 'answer-1',
      question_id: 'question-1',
      suggested_points: 3.5,
      feedback: 'Còn thiếu bối cảnh.',
      evidence: 'Học sinh nêu việc thay triều đại.',
      citations: [{ segment_id: 'segment-1', excerpt: 'Cuối thời Lý' }],
    }] })));
    const provider = createGeminiWrittenGradingProvider({
      apiKey: 'key', model: 'model', timeoutMs: 1000, fetchImpl,
    });

    await expect(provider.grade({ answers: [answer] })).resolves.toEqual({
      suggestions: [{
        answerId: 'answer-1',
        questionId: 'question-1',
        suggestedPoints: 3.5,
        feedback: 'Còn thiếu bối cảnh.',
        evidence: 'Học sinh nêu việc thay triều đại.',
        citations: [{ segmentId: 'segment-1', excerpt: 'Cuối thời Lý' }],
      }],
    });
  });

  it.each([
    ['points outside range', { ...answer, response: { answer_id: 'answer-1', question_id: 'question-1', suggested_points: 5, feedback: '', evidence: '', citations: [] } }],
    ['unknown answer', { ...answer, response: { answer_id: 'answer-2', question_id: 'question-1', suggested_points: 2, feedback: '', evidence: '', citations: [] } }],
    ['unknown question', { ...answer, response: { answer_id: 'answer-1', question_id: 'question-2', suggested_points: 2, feedback: '', evidence: '', citations: [] } }],
    ['unknown citation', { ...answer, response: { answer_id: 'answer-1', question_id: 'question-1', suggested_points: 2, feedback: '', evidence: '', citations: [{ segment_id: 'segment-2' }] } }],
  ])('rejects %s', async (_label, testCase) => {
    const fetchImpl = vi.fn().mockResolvedValue(response(geminiBody({ suggestions: [testCase.response] })));
    const provider = createGeminiWrittenGradingProvider({ apiKey: 'key', model: 'model', timeoutMs: 1000, fetchImpl });

    await expect(provider.grade({ answers: [answer] })).rejects.toMatchObject({
      code: 'AI_PROVIDER_INVALID_RESPONSE',
    });
  });

  it('reports an unavailable provider without making a request', async () => {
    const fetchImpl = vi.fn();
    const provider = createGeminiWrittenGradingProvider({ model: 'model', timeoutMs: 1000, fetchImpl });
    await expect(provider.grade({ answers: [answer] })).rejects.toMatchObject({
      code: 'AI_PROVIDER_UNAVAILABLE',
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('maps aborts to a timeout code', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    const provider = createGeminiWrittenGradingProvider({ apiKey: 'key', model: 'model', timeoutMs: 1, fetchImpl });
    await expect(provider.grade({ answers: [answer] })).rejects.toMatchObject({
      code: 'AI_PROVIDER_TIMEOUT',
    });
  });

  it('automatically retries a transient provider response', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(response({}, 503))
      .mockResolvedValueOnce(response(geminiBody({ suggestions: [{
        answer_id: 'answer-1', question_id: 'question-1', suggested_points: 3,
        feedback: 'Đúng ý chính.', evidence: 'Nêu đúng sự kiện.',
        citations: [{ segment_id: 'segment-1' }],
      }] })));
    const provider = createGeminiWrittenGradingProvider({
      apiKey: 'key', model: 'model', timeoutMs: 1000, maxRetries: 1, retryBaseDelayMs: 0, fetchImpl,
    });

    await expect(provider.grade({ answers: [answer] })).resolves.toMatchObject({
      suggestions: [{ suggestedPoints: 3 }],
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
