import { describe, expect, it, vi, beforeEach } from 'vitest';
import { prisma } from '../../../../../backend/src/lib/prisma.js';
import { selfPracticeWrittenGradingRepository } from '../../../../../backend/src/modules/student/self-practice-written-grading.repository.js';
import * as progress from '../../../../../backend/src/modules/progress/lesson-progress.repository.js';

describe('self-practice written grading repository', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('claims pending, failed and stranded processing sessions but never graded', async () => {
    const updateMany = vi.spyOn(prisma.selfPracticeSession, 'updateMany').mockResolvedValue({ count: 1 });
    await expect(selfPracticeWrittenGradingRepository.claimAttempt('session-1', new Date('2026-11-30T12:00:00Z'), 30_000)).resolves.toMatch(/^.+$/);
    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ OR: expect.arrayContaining([
      expect.objectContaining({ status: { in: ['PENDING', 'FAILED'] } }),
      expect.objectContaining({ status: 'PROCESSING' }),
    ]) }) }));
    expect(updateMany.mock.calls[0][0].where.OR[1].grading_started_at.lt).toEqual(new Date('2026-11-30T11:59:30Z'));
  });

  it('ignores a stale result when the attempt token no longer matches', async () => {
    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback({
      $queryRaw: vi.fn().mockResolvedValue([{ id: 'session-1' }]),
      selfPracticeSession: { findFirst: vi.fn().mockResolvedValue(null) },
    }));
    await expect(selfPracticeWrittenGradingRepository.saveResult({ sessionId: 'session-1', attemptId: 'stale', completedAt: new Date(), suggestions: [] })).resolves.toEqual({ applied: false });
    expect(vi.spyOn(progress, 'recordLessonScoreAndRefreshProgress')).not.toHaveBeenCalled();
  });

  it('locks the session before answer writes so a lost attempt cannot commit partial results', async () => {
    const answerUpdate = vi.fn().mockResolvedValue({});
    const answerCitationDelete = vi.fn().mockResolvedValue({});
    const sessionUpdate = vi.fn().mockResolvedValue({ count: 1 });
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([{ id: 'session-1' }]),
      selfPracticeSession: {
        findFirst: vi.fn().mockResolvedValue(null),
        updateMany: sessionUpdate,
      },
      studentAnswer: { update: answerUpdate },
      answerCitation: { deleteMany: answerCitationDelete, createMany: vi.fn() },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback(tx));

    await expect(selfPracticeWrittenGradingRepository.saveResult({
      sessionId: 'session-1', attemptId: 'stale', completedAt: new Date(),
      suggestions: [{ answerId: 'answer-1', questionId: 'question-1', suggestedPoints: 4, feedback: 'Đạt', evidence: 'Có ý', citations: [{ segmentId: 'segment-1' }] }],
    })).resolves.toEqual({ applied: false });
    expect(tx.$queryRaw).toHaveBeenCalledOnce();
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.selfPracticeSession.findFirst.mock.invocationCallOrder[0]);
    expect(answerUpdate).not.toHaveBeenCalled();
    expect(answerCitationDelete).not.toHaveBeenCalled();
    expect(sessionUpdate).not.toHaveBeenCalled();
  });

  it('returns retryable and terminal session states while retaining answer text', async () => {
    const sessionUpdate = vi.fn().mockResolvedValue({ count: 1 });
    const answerUpdate = vi.fn().mockResolvedValue({ count: 2 });
    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback({
      selfPracticeSession: { updateMany: sessionUpdate },
      studentAnswer: { updateMany: answerUpdate },
    }));
    await expect(selfPracticeWrittenGradingRepository.finishFailure({ sessionId: 'session-1', attemptId: 'attempt-1', completedAt: new Date(), errorCode: 'AI_PROVIDER_TIMEOUT', terminal: false })).resolves.toEqual({ applied: true });
    expect(sessionUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'PENDING' }) }));
    expect(answerUpdate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ grading_status: 'PENDING' }) }));
  });
});
