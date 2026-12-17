import { beforeEach, describe, expect, it, vi } from 'vitest';
import { studentAiSummaryHandler } from '../../../../../../backend/src/modules/automation/handlers/student-ai-summary.handler.js';
import { studentSummaryRepository } from '../../../../../../backend/src/modules/teacher/ai-summary/student-summary.repository.js';
import { setStudentSummaryProvider } from '../../../../../../backend/src/modules/teacher/ai-summary/student-summary.provider.js';

describe('Student AI summary automation', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('stores computed topic counts and never trusts model counts', async () => {
    vi.spyOn(studentSummaryRepository, 'claim').mockResolvedValue({
      id: 'summary-1', requestedVersion: 2, processedVersion: 1,
      summary: 'Bản trước', topics: [{ label: 'Nhà Lý', count: 1 }], subjectName: 'Lịch sử',
    });
    vi.spyOn(studentSummaryRepository, 'findPrompts').mockResolvedValue([
      { messageId: 'message-1', content: 'Nhà Lý thành lập khi nào?', createdAt: new Date('2026-11-29T10:00:00Z') },
      { messageId: 'message-2', content: 'Ai dời đô?', createdAt: new Date('2026-11-29T10:01:00Z') },
    ]);
    const save = vi.spyOn(studentSummaryRepository, 'saveResult').mockResolvedValue(undefined);
    setStudentSummaryProvider({
      summarize: vi.fn().mockResolvedValue({
        summary: 'Bản mới',
        topics: [{ label: 'Nhà Lý', sourceMessageIds: ['message-1', 'message-2', 'message-2'] }],
        learningSignals: ['Cần củng cố mốc thời gian.'],
      }),
    });

    await studentAiSummaryHandler.run({
      schemaVersion: 1, studentId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      classroomSubjectId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', requestedVersion: 2,
    }, { jobId: 'job-1', attemptCount: 1, now: new Date('2026-11-29T10:02:00Z') });

    expect(save).toHaveBeenCalledWith(expect.objectContaining({
      requestedVersion: 2,
      promptCount: 2,
      topics: [{ label: 'Nhà Lý', count: 2 }],
    }));
  });

  it('does not expose prompts from another subject', async () => {
    vi.spyOn(studentSummaryRepository, 'claim').mockResolvedValue({
      id: 'summary-1', requestedVersion: 1, processedVersion: 0,
      summary: null, topics: [], subjectName: 'Lịch sử',
    });
    const findPrompts = vi.spyOn(studentSummaryRepository, 'findPrompts').mockResolvedValue([]);
    vi.spyOn(studentSummaryRepository, 'saveResult').mockResolvedValue(undefined);
    setStudentSummaryProvider({ summarize: vi.fn() });

    await studentAiSummaryHandler.run({
      schemaVersion: 1, studentId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      classroomSubjectId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', requestedVersion: 1,
    }, { jobId: 'job-1', attemptCount: 1, now: new Date() });

    expect(findPrompts).toHaveBeenCalledWith(
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
    );
  });

  it('retries a newer version instead of losing it while another summary is processing', async () => {
    vi.spyOn(studentSummaryRepository, 'claim').mockResolvedValue({ busy: true } as never);

    await expect(studentAiSummaryHandler.run({
      schemaVersion: 1, studentId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      classroomSubjectId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', requestedVersion: 2,
    }, { jobId: 'job-2', attemptCount: 1, now: new Date() })).rejects.toMatchObject({
      code: 'STUDENT_AI_SUMMARY_BUSY', retryable: true,
    });
  });

  it('automatically retries invalid summary output before requiring manual retry', async () => {
    vi.spyOn(studentSummaryRepository, 'claim').mockResolvedValue({
      id: 'summary-1', requestedVersion: 1, processedVersion: 0,
      summary: null, topics: [], subjectName: 'Lịch sử',
    });
    vi.spyOn(studentSummaryRepository, 'findPrompts').mockResolvedValue([
      { messageId: 'message-1', content: 'Nhà Lý thành lập khi nào?', createdAt: new Date() },
    ]);
    const fail = vi.spyOn(studentSummaryRepository, 'fail').mockResolvedValue(undefined);
    setStudentSummaryProvider({
      summarize: vi.fn().mockRejectedValue(Object.assign(new Error('invalid'), {
        code: 'AI_PROVIDER_INVALID_RESPONSE',
      })),
    });

    await expect(studentAiSummaryHandler.run({
      schemaVersion: 1, studentId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      classroomSubjectId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', requestedVersion: 1,
    }, { jobId: 'job-3', attemptCount: 1, now: new Date() })).rejects.toMatchObject({
      code: 'AI_PROVIDER_INVALID_RESPONSE', retryable: true,
    });
    expect(fail).toHaveBeenCalledWith('summary-1', 1, 'AI_PROVIDER_INVALID_RESPONSE', false);
  });
});
