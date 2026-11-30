import { beforeEach, describe, expect, it, vi } from 'vitest';
import { selfPracticeWrittenGradingHandler } from '../../../../../../backend/src/modules/automation/handlers/self-practice-written-grading.handler.js';
import { selfPracticeWrittenGradingRepository } from '../../../../../../backend/src/modules/student/self-practice-written-grading.repository.js';
import { writtenGradingProvider } from '../../../../../../backend/src/modules/teacher/written-grading/written-grading.provider.js';

const payload = { schemaVersion: 1 as const, sessionId: '11111111-1111-4111-8111-111111111111' };
const context = { jobId: 'job-1', attemptCount: 1, now: new Date('2026-11-30T12:00:00Z') };

function session(status: 'PENDING' | 'PROCESSING' | 'GRADED' = 'PENDING') {
  return {
    id: payload.sessionId, status, classroom_subject_id: 'subject-1', student_id: 'student-1', submitted_at: new Date('2026-11-30T11:00:00Z'),
    questions: [{ id: 'q-1', prompt: 'Câu hỏi', max_points: 4, lesson_id: 'lesson-1', marking_criteria: 'Nêu đúng ý',
      citations: [{ segment: { id: 'segment-1', content: 'Nguồn', position_label: 'Trang 1', processing_status: 'PROCESSED',
        materialVersion: { material: { lesson: { classroom_subject_id: 'subject-1' } } } } }] }],
    answers: [{ id: 'answer-1', question_id: 'q-1', answer: 'Bài làm', grading_status: 'PENDING' }],
  };
}

describe('self-practice written grading automation handler', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('grades every eligible answer and persists one fenced result', async () => {
    vi.spyOn(selfPracticeWrittenGradingRepository, 'findForAutomation').mockResolvedValue(session() as never);
    vi.spyOn(selfPracticeWrittenGradingRepository, 'claimAttempt').mockResolvedValue('attempt-1');
    vi.spyOn(writtenGradingProvider, 'grade').mockResolvedValue({ suggestions: [{
      answerId: 'answer-1', questionId: 'q-1', suggestedPoints: 3,
      feedback: 'Đúng ý', evidence: 'Nêu đúng mốc', citations: [{ segmentId: 'segment-1' }],
    }] });
    const save = vi.spyOn(selfPracticeWrittenGradingRepository, 'saveResult').mockResolvedValue({ applied: true });

    await selfPracticeWrittenGradingHandler.run(payload, context);

    expect(writtenGradingProvider.grade).toHaveBeenCalledWith({ answers: [{
      answerId: 'answer-1', questionId: 'q-1', prompt: 'Câu hỏi', answer: 'Bài làm',
      maxPoints: 4, markingCriteria: 'Nêu đúng ý',
      segments: [{ id: 'segment-1', content: 'Nguồn', positionLabel: 'Trang 1' }],
    }] });
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ attemptId: 'attempt-1', suggestions: [expect.objectContaining({ answerId: 'answer-1', evidence: 'Nêu đúng mốc' })] }));
  });

  it('does not invoke AI when any answer is permanently ineligible', async () => {
    vi.spyOn(selfPracticeWrittenGradingRepository, 'findForAutomation').mockResolvedValue({
      ...session(), questions: [{ ...session().questions[0], marking_criteria: null }],
    } as never);
    vi.spyOn(selfPracticeWrittenGradingRepository, 'claimAttempt').mockResolvedValue('attempt-1');
    const grade = vi.spyOn(writtenGradingProvider, 'grade');
    const failure = vi.spyOn(selfPracticeWrittenGradingRepository, 'finishFailure').mockResolvedValue({ applied: true });

    await expect(selfPracticeWrittenGradingHandler.run(payload, context)).rejects.toMatchObject({ code: 'SELF_PRACTICE_WRITTEN_INELIGIBLE', retryable: false });
    expect(grade).not.toHaveBeenCalled();
    expect(failure).toHaveBeenCalledWith(expect.objectContaining({ terminal: true }));
  });

  it('records a retryable provider failure as pending until the attempt budget ends', async () => {
    vi.spyOn(selfPracticeWrittenGradingRepository, 'findForAutomation').mockResolvedValue(session() as never);
    vi.spyOn(selfPracticeWrittenGradingRepository, 'claimAttempt').mockResolvedValue('attempt-1');
    vi.spyOn(writtenGradingProvider, 'grade').mockRejectedValue(Object.assign(new Error('timeout'), { code: 'AI_PROVIDER_TIMEOUT' }));
    const failure = vi.spyOn(selfPracticeWrittenGradingRepository, 'finishFailure').mockResolvedValue({ applied: true });

    await expect(selfPracticeWrittenGradingHandler.run(payload, context)).rejects.toMatchObject({ retryable: true });
    expect(failure).toHaveBeenCalledWith(expect.objectContaining({ terminal: false }));
  });

  it('automatically retries invalid provider output until the attempt budget ends', async () => {
    vi.spyOn(selfPracticeWrittenGradingRepository, 'findForAutomation').mockResolvedValue(session() as never);
    vi.spyOn(selfPracticeWrittenGradingRepository, 'claimAttempt').mockResolvedValue('attempt-1');
    vi.spyOn(writtenGradingProvider, 'grade').mockResolvedValue({ suggestions: [] });
    const failure = vi.spyOn(selfPracticeWrittenGradingRepository, 'finishFailure').mockResolvedValue({ applied: true });

    await expect(selfPracticeWrittenGradingHandler.run(payload, context)).rejects.toMatchObject({ code: 'AI_PROVIDER_INVALID_RESPONSE', retryable: true });
    expect(failure).toHaveBeenCalledWith(expect.objectContaining({ terminal: false }));
  });

  it.each([
    ['missing', null], ['already graded', session('GRADED')],
  ])('ignores a %s session', async (_label, current) => {
    vi.spyOn(selfPracticeWrittenGradingRepository, 'findForAutomation').mockResolvedValue(current as never);
    const grade = vi.spyOn(writtenGradingProvider, 'grade');
    await selfPracticeWrittenGradingHandler.run(payload, context);
    expect(grade).not.toHaveBeenCalled();
  });

  it('reclaiming a processing session replaces the attempt token', async () => {
    vi.spyOn(selfPracticeWrittenGradingRepository, 'findForAutomation').mockResolvedValue(session('PROCESSING') as never);
    const claim = vi.spyOn(selfPracticeWrittenGradingRepository, 'claimAttempt').mockResolvedValue('new-attempt');
    vi.spyOn(writtenGradingProvider, 'grade').mockResolvedValue({ suggestions: [{
      answerId: 'answer-1', questionId: 'q-1', suggestedPoints: 3, feedback: 'Tốt', evidence: 'Có ý', citations: [{ segmentId: 'segment-1' }],
    }] });
    vi.spyOn(selfPracticeWrittenGradingRepository, 'saveResult').mockResolvedValue({ applied: true });
    await selfPracticeWrittenGradingHandler.run(payload, context);
    expect(claim).toHaveBeenCalledWith(payload.sessionId, context.now, undefined);
  });

  it('does not acknowledge a queue job when the session claim is unavailable', async () => {
    vi.spyOn(selfPracticeWrittenGradingRepository, 'findForAutomation').mockResolvedValue(session() as never);
    vi.spyOn(selfPracticeWrittenGradingRepository, 'claimAttempt').mockResolvedValue(null);
    const grade = vi.spyOn(writtenGradingProvider, 'grade');

    await expect(selfPracticeWrittenGradingHandler.run(payload, { ...context, leaseMs: 30_000 }))
      .rejects.toMatchObject({ code: 'SELF_PRACTICE_WRITTEN_CLAIM_UNAVAILABLE', retryable: true });
    expect(grade).not.toHaveBeenCalled();
  });

  it('fails closed when a citation does not expose its owning classroom subject', async () => {
    const source = session();
    source.questions[0].citations[0].segment.materialVersion = undefined;
    vi.spyOn(selfPracticeWrittenGradingRepository, 'findForAutomation').mockResolvedValue(source as never);
    vi.spyOn(selfPracticeWrittenGradingRepository, 'claimAttempt').mockResolvedValue('attempt-1');
    const grade = vi.spyOn(writtenGradingProvider, 'grade');
    const failure = vi.spyOn(selfPracticeWrittenGradingRepository, 'finishFailure').mockResolvedValue({ applied: true });

    await expect(selfPracticeWrittenGradingHandler.run(payload, context)).rejects.toMatchObject({ code: 'SELF_PRACTICE_WRITTEN_INELIGIBLE', retryable: false });
    expect(grade).not.toHaveBeenCalled();
    expect(failure).toHaveBeenCalledWith(expect.objectContaining({ terminal: true }));
  });
});
