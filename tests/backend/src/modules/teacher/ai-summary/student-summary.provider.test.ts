import { describe, expect, it, vi } from 'vitest';
import { createGeminiStudentSummaryProvider } from '../../../../../../backend/src/modules/teacher/ai-summary/gemini-student-summary.provider.js';

function response(payload: unknown) {
  return new Response(JSON.stringify({
    candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

describe('Gemini Student summary provider', () => {
  it('normalizes Gemini array output and maps numeric evidence indexes to prompt UUIDs', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response([{
      subject: 'Lịch sử',
      learning_content: 'Học sinh tập trung vào thời Lý và sự kiện dời đô.',
      common_confusions: 'Cần củng cố trình tự các mốc lịch sử.',
      teaching_suggestions: 'Ôn lại mốc thời gian bằng sơ đồ.',
      source_message_ids: [0, 1],
    }]));
    const provider = createGeminiStudentSummaryProvider({
      apiKey: 'key', model: 'model', timeoutMs: 1_000, fetchImpl,
    });

    const result = await provider.summarize({
      subjectName: 'Lịch sử', previousSummary: null, existingTopicLabels: [],
      prompts: [
        { messageId: 'message-1', content: 'Nhà Lý dời đô về đâu?' },
        { messageId: 'message-2', content: 'Thời Lý có sự kiện nào quan trọng?' },
      ],
    });

    expect(result.summary).toContain('Học sinh tập trung vào thời Lý');
    expect(result.summary).toContain('Ôn lại mốc thời gian');
    expect(result.topics).toEqual([{ label: 'Lịch sử', sourceMessageIds: ['message-1', 'message-2'] }]);
    expect(result.learningSignals).toEqual(['Cần củng cố trình tự các mốc lịch sử.']);

    const body = JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body));
    expect(body.generationConfig.responseSchema.type).toBe('OBJECT');
    expect(body.generationConfig.responseSchema.properties.topics.items.properties.source_message_ids.items.type).toBe('STRING');
  });

  it('maps echoed prompt text in source evidence back to its UUID', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response({
      summary: 'Tóm tắt nội dung học tập.',
      topics: [{ label: 'Nhà Lý', source_message_ids: ['Nhà Lý dời đô về đâu?'] }],
      learning_signals: [],
    }));
    const provider = createGeminiStudentSummaryProvider({
      apiKey: 'key', model: 'model', timeoutMs: 1_000, fetchImpl,
    });

    await expect(provider.summarize({
      subjectName: 'Lịch sử', previousSummary: null, existingTopicLabels: [],
      prompts: [{ messageId: 'message-1', content: 'Nhà Lý dời đô về đâu?' }],
    })).resolves.toMatchObject({
      topics: [{ label: 'Nhà Lý', sourceMessageIds: ['message-1'] }],
    });
  });

  it('accepts structured, non-diagnostic output tied to known prompt IDs', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(response({
      summary: 'Học sinh thường hỏi về sự kiện thành lập nhà Lý.',
      topics: [{ label: 'Nhà Lý', source_message_ids: ['message-1', 'message-1'] }],
      learning_signals: ['Nên củng cố trình tự các mốc lịch sử.'],
    }));
    const provider = createGeminiStudentSummaryProvider({
      apiKey: 'key', model: 'model', timeoutMs: 1_000, fetchImpl,
    });

    await expect(provider.summarize({
      subjectName: 'Lịch sử',
      previousSummary: null,
      existingTopicLabels: [],
      prompts: [{ messageId: 'message-1', content: 'Nhà Lý thành lập khi nào?' }],
    })).resolves.toEqual({
      summary: 'Học sinh thường hỏi về sự kiện thành lập nhà Lý.',
      topics: [{ label: 'Nhà Lý', sourceMessageIds: ['message-1'] }],
      learningSignals: ['Nên củng cố trình tự các mốc lịch sử.'],
    });
  });

  it('rejects topic evidence that references an unknown prompt', async () => {
    const provider = createGeminiStudentSummaryProvider({
      apiKey: 'key', model: 'model', timeoutMs: 1_000,
      fetchImpl: vi.fn().mockResolvedValue(response({
        summary: 'Tóm tắt.',
        topics: [{ label: 'Nhà Lý', source_message_ids: ['unknown'] }],
        learning_signals: [],
      })),
    });

    await expect(provider.summarize({
      subjectName: 'Lịch sử', previousSummary: null, existingTopicLabels: [],
      prompts: [{ messageId: 'message-1', content: 'Câu hỏi' }],
    })).rejects.toMatchObject({ code: 'AI_PROVIDER_INVALID_RESPONSE' });
  });

  it('automatically retries a transient provider response', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(new Response('{}', { status: 503 }))
      .mockResolvedValueOnce(response({
        summary: 'Học sinh hỏi về nhà Lý.',
        topics: [{ label: 'Nhà Lý', source_message_ids: ['message-1'] }],
        learning_signals: [],
      }));
    const provider = createGeminiStudentSummaryProvider({
      apiKey: 'key', model: 'model', timeoutMs: 1_000, maxRetries: 1, retryBaseDelayMs: 0, fetchImpl,
    });

    await expect(provider.summarize({
      subjectName: 'Lịch sử', previousSummary: null, existingTopicLabels: [],
      prompts: [{ messageId: 'message-1', content: 'Nhà Lý thành lập khi nào?' }],
    })).resolves.toMatchObject({ summary: 'Học sinh hỏi về nhà Lý.' });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
