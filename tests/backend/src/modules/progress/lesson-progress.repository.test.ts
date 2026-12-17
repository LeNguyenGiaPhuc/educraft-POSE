import { describe, expect, it, vi } from 'vitest';
import { recordLessonScoreAndRefreshProgress } from '../../../../../backend/src/modules/progress/lesson-progress.repository.js';

function transaction(history = [{ id: 'score-1', earned_points: 4, max_points: 10 }]) {
  return {
    $executeRaw: vi.fn().mockResolvedValue(1),
    lessonScoreResult: {
      create: vi.fn().mockResolvedValue({ id: 'score-1', earned_points: 4, max_points: 10 }),
      findMany: vi.fn().mockResolvedValue(history),
    },
    studentLessonProgress: { upsert: vi.fn().mockResolvedValue({}) },
  } as any;
}

const base = {
  studentId: '11111111-1111-4111-8111-111111111111',
  classroomSubjectId: '22222222-2222-4222-8222-222222222222',
  lessonId: '33333333-3333-4333-8333-333333333333',
  stream: 'SELF_PRACTICE' as const,
  earnedPoints: 4,
  maxPoints: 10,
  occurredAt: new Date('2026-11-30T08:00:00Z'),
  gradedAt: new Date('2026-11-30T08:01:00Z'),
  source: { selfPracticeSessionId: '44444444-4444-4444-8444-444444444444' },
};

describe('lesson progress repository', () => {
  it('acquires the per-student lesson stream advisory lock before writing a score', async () => {
    const tx = transaction();

    await recordLessonScoreAndRefreshProgress(tx, base);

    expect(tx.$executeRaw).toHaveBeenCalledOnce();
    expect(tx.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.lessonScoreResult.create.mock.invocationCallOrder[0]);
    expect(tx.lessonScoreResult.create.mock.invocationCallOrder[0]).toBeLessThan(tx.lessonScoreResult.findMany.mock.invocationCallOrder[0]);
    expect(tx.lessonScoreResult.findMany.mock.invocationCallOrder[0]).toBeLessThan(tx.studentLessonProgress.upsert.mock.invocationCallOrder[0]);
  });

  it('marks difficulty after a score below 50 percent', async () => {
    const tx = transaction([{ id: 'score-1', earned_points: 4, max_points: 10 }]);

    await recordLessonScoreAndRefreshProgress(tx, base);

    expect(tx.studentLessonProgress.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ has_difficulty: true, last_result_id: 'score-1' }),
      update: { has_difficulty: true, last_result_id: 'score-1' },
    }));
  });

  it('clears difficulty after a later score at or above 70 percent', async () => {
    const tx = transaction([
      { id: 'score-old', earned_points: 4, max_points: 10 },
      { id: 'score-new', earned_points: 8, max_points: 10 },
    ]);

    await recordLessonScoreAndRefreshProgress(tx, { ...base, earnedPoints: 8 });

    expect(tx.studentLessonProgress.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ has_difficulty: false, last_result_id: 'score-new' }),
      update: { has_difficulty: false, last_result_id: 'score-new' },
    }));
  });

  it('preserves the previous difficulty state for a score from 50 through below 70 percent', async () => {
    const tx = transaction([
      { id: 'score-old', earned_points: 4, max_points: 10 },
      { id: 'score-new', earned_points: 6, max_points: 10 },
    ]);

    await recordLessonScoreAndRefreshProgress(tx, { ...base, earnedPoints: 6 });

    expect(tx.studentLessonProgress.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ has_difficulty: true, last_result_id: 'score-new' }),
    }));
  });

  it('writes exactly one source foreign key for assigned versus self-practice results', async () => {
    const tx = transaction();

    await recordLessonScoreAndRefreshProgress(tx, base);
    await recordLessonScoreAndRefreshProgress(tx, {
      ...base,
      stream: 'ASSIGNED',
      source: { exerciseSubmissionId: '55555555-5555-4555-8555-555555555555' },
    });

    expect(tx.lessonScoreResult.create).toHaveBeenNthCalledWith(1, expect.objectContaining({ data: expect.objectContaining({
      self_practice_session_id: '44444444-4444-4444-8444-444444444444', exercise_submission_id: null,
    }) }));
    expect(tx.lessonScoreResult.create).toHaveBeenNthCalledWith(2, expect.objectContaining({ data: expect.objectContaining({
      exercise_submission_id: '55555555-5555-4555-8555-555555555555', self_practice_session_id: null,
    }) }));
  });
});
