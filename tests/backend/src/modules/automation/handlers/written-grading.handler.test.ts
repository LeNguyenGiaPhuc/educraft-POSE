import { beforeEach, describe, expect, it, vi } from 'vitest';
import { writtenGradingHandler } from '../../../../../../backend/src/modules/automation/handlers/written-grading.handler.js';
import { writtenGradingRepository } from '../../../../../../backend/src/modules/teacher/written-grading/written-grading.repository.js';
import { writtenGradingProvider } from '../../../../../../backend/src/modules/teacher/written-grading/written-grading.provider.js';

const payload = {
  schemaVersion: 1 as const,
  submissionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  gradingVersion: 1,
};
const context = { jobId: 'job-1', attemptCount: 1, now: new Date('2026-11-29T12:00:00Z') };

function answer(id: string, eligible = true) {
  return {
    id,
    answer: 'Bài làm',
    question: {
      id: `question-${id}`,
      prompt: 'Câu hỏi',
      max_points: 4,
      marking_criteria: eligible ? 'Nêu đúng hai ý' : null,
      citations: eligible ? [{
        segment: {
          id: `segment-${id}`,
          content: 'Nguồn',
          position_label: 'Trang 1',
          processing_status: 'PROCESSED',
          materialVersion: {
            processing_status: 'PROCESSED',
            published_at: new Date(),
            material: {
              status: 'PUBLISHED',
              lesson: { classroom_subject_id: 'subject-1' },
            },
          },
        },
      }] : [],
    },
  };
}

function submission(answers = [answer('a1')]) {
  return {
    id: payload.submissionId,
    grading_status: 'PENDING',
    grading_version: 1,
    activity: { activity: { classroom_subject_id: 'subject-1' } },
    aiDraft: { status: 'PENDING', grading_version: 1 },
    answers,
  };
}

describe('written grading automation handler', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('persists AI suggestions for all eligible answers', async () => {
    vi.spyOn(writtenGradingRepository, 'findSubmissionForAutomation').mockResolvedValue(submission() as never);
    vi.spyOn(writtenGradingRepository, 'claimDraft').mockResolvedValue('attempt-1');
    vi.spyOn(writtenGradingProvider, 'grade').mockResolvedValue({ suggestions: [{
      answerId: 'a1', questionId: 'question-a1', suggestedPoints: 3,
      feedback: 'Tốt', evidence: 'Đúng ý', citations: [{ segmentId: 'segment-a1' }],
    }] });
    const save = vi.spyOn(writtenGradingRepository, 'saveDraft').mockResolvedValue({ applied: true });

    await writtenGradingHandler.run(payload, context);

    expect(save).toHaveBeenCalledWith(expect.objectContaining({
      suggestions: [expect.objectContaining({ answerId: 'a1', status: 'READY', suggestedPoints: 3 })],
    }));
  });

  it('grades eligible answers and marks unsupported answers manual-required', async () => {
    vi.spyOn(writtenGradingRepository, 'findSubmissionForAutomation').mockResolvedValue(
      submission([answer('a1'), answer('a2', false)]) as never
    );
    vi.spyOn(writtenGradingRepository, 'claimDraft').mockResolvedValue('attempt-1');
    vi.spyOn(writtenGradingProvider, 'grade').mockResolvedValue({ suggestions: [{
      answerId: 'a1', questionId: 'question-a1', suggestedPoints: 3,
      feedback: 'Tốt', evidence: 'Đúng ý', citations: [],
    }] });
    const save = vi.spyOn(writtenGradingRepository, 'saveDraft').mockResolvedValue({ applied: true });

    await writtenGradingHandler.run(payload, context);

    expect(save).toHaveBeenCalledWith(expect.objectContaining({
      suggestions: expect.arrayContaining([
        expect.objectContaining({ answerId: 'a1', status: 'READY' }),
        expect.objectContaining({ answerId: 'a2', status: 'MANUAL_REQUIRED' }),
      ]),
    }));
  });

  it('does not call AI when every answer requires manual grading', async () => {
    vi.spyOn(writtenGradingRepository, 'findSubmissionForAutomation').mockResolvedValue(
      submission([answer('a1', false)]) as never
    );
    vi.spyOn(writtenGradingRepository, 'claimDraft').mockResolvedValue('attempt-1');
    const grade = vi.spyOn(writtenGradingProvider, 'grade');
    vi.spyOn(writtenGradingRepository, 'saveDraft').mockResolvedValue({ applied: true });

    await writtenGradingHandler.run(payload, context);
    expect(grade).not.toHaveBeenCalled();
  });

  it.each([
    ['stale version', { ...submission(), grading_version: 2 }],
    ['already finalized', { ...submission(), grading_status: 'GRADED' }],
  ])('ignores a %s', async (_label, current) => {
    vi.spyOn(writtenGradingRepository, 'findSubmissionForAutomation').mockResolvedValue(current as never);
    const grade = vi.spyOn(writtenGradingProvider, 'grade');
    await writtenGradingHandler.run(payload, context);
    expect(grade).not.toHaveBeenCalled();
  });

  it('records provider failure and requests an automatic retry', async () => {
    vi.spyOn(writtenGradingRepository, 'findSubmissionForAutomation').mockResolvedValue(submission() as never);
    vi.spyOn(writtenGradingRepository, 'claimDraft').mockResolvedValue('attempt-1');
    vi.spyOn(writtenGradingProvider, 'grade').mockRejectedValue(Object.assign(new Error('timeout'), {
      code: 'AI_PROVIDER_TIMEOUT',
    }));
    const fail = vi.spyOn(writtenGradingRepository, 'finishFailure').mockResolvedValue({ applied: true });

    await expect(writtenGradingHandler.run(payload, context)).rejects.toMatchObject({ retryable: true });
    expect(fail).toHaveBeenCalledWith(expect.objectContaining({ terminal: false }));
  });

  it('automatically retries invalid provider output before requiring manual retry', async () => {
    vi.spyOn(writtenGradingRepository, 'findSubmissionForAutomation').mockResolvedValue(submission() as never);
    vi.spyOn(writtenGradingRepository, 'claimDraft').mockResolvedValue('attempt-1');
    vi.spyOn(writtenGradingProvider, 'grade').mockRejectedValue(Object.assign(new Error('invalid'), {
      code: 'AI_PROVIDER_INVALID_RESPONSE',
    }));
    const fail = vi.spyOn(writtenGradingRepository, 'finishFailure').mockResolvedValue({ applied: true });

    await expect(writtenGradingHandler.run(payload, context)).rejects.toMatchObject({ retryable: true });
    expect(fail).toHaveBeenCalledWith(expect.objectContaining({ terminal: false }));
  });
});
