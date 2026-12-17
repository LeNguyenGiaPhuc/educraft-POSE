import { beforeEach, describe, expect, it, vi } from 'vitest';
import { writtenGradingService } from '../../../../../../backend/src/modules/teacher/written-grading/written-grading.service.js';
import { writtenGradingRepository } from '../../../../../../backend/src/modules/teacher/written-grading/written-grading.repository.js';
import * as teacherPolicy from '../../../../../../backend/src/modules/teacher/access/teacher-subject.policy.js';
import { ConflictError } from '../../../../../../backend/src/shared/errors/app-error.js';

const review = {
  id: 'submission-1',
  grading_status: 'PENDING',
  grading_version: 1,
  teacher_comment: null,
  total_score: null,
  graded_at: null,
  activity: { activity: { classroom_subject_id: 'subject-1' } },
  answers: [{
    id: 'answer-1', answer: 'Bài làm', earned_points: null, explanation: null,
    question: { id: 'question-1', prompt: 'Câu hỏi', max_points: 4, lesson_id: 'lesson-1' },
  }],
  aiDraft: {
    status: 'PROCESSED', grading_version: 1,
    suggestions: [{ answer_id: 'answer-1', status: 'READY', suggested_points: 3 }],
  },
};

describe('written grading service', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('authorizes the assigned Teacher before exposing the draft', async () => {
    vi.spyOn(writtenGradingRepository, 'findReview').mockResolvedValue(review as never);
    const policy = vi.spyOn(teacherPolicy, 'requireAssignedSubject').mockResolvedValue({} as never);

    await expect(writtenGradingService.getReview('teacher-1', 'submission-1')).resolves.toBe(review);
    expect(policy).toHaveBeenCalledWith('teacher-1', 'subject-1');
  });

  it('retries only a failed current grading version', async () => {
    vi.spyOn(writtenGradingRepository, 'findReview').mockResolvedValue({
      ...review, aiDraft: { ...review.aiDraft, status: 'FAILED' },
    } as never);
    vi.spyOn(teacherPolicy, 'requireAssignedSubject').mockResolvedValue({} as never);
    const retry = vi.spyOn(writtenGradingRepository, 'retryFailedDraft').mockResolvedValue({
      status: 'PENDING', grading_version: 1,
    } as never);

    await expect(writtenGradingService.retry('teacher-1', 'submission-1')).resolves.toEqual({
      status: 'PENDING', gradingVersion: 1,
    });
    expect(retry).toHaveBeenCalledWith('submission-1', 1);
  });

  it.each(['PENDING', 'PROCESSING', 'PROCESSED'] as const)(
    'rejects retry for %s draft state', async (status) => {
      vi.spyOn(writtenGradingRepository, 'findReview').mockResolvedValue({
        ...review, aiDraft: { ...review.aiDraft, status },
      } as never);
      vi.spyOn(teacherPolicy, 'requireAssignedSubject').mockResolvedValue({} as never);
      await expect(writtenGradingService.retry('teacher-1', 'submission-1')).rejects.toThrow(
        ConflictError
      );
    }
  );

  it('rejects points outside the question maximum before finalization', async () => {
    vi.spyOn(writtenGradingRepository, 'findReview').mockResolvedValue(review as never);
    vi.spyOn(teacherPolicy, 'requireAssignedSubject').mockResolvedValue({} as never);

    await expect(writtenGradingService.finalize('teacher-1', 'submission-1', {
      answers: [{ answerId: 'answer-1', earnedPoints: 5, feedback: 'Sai thang điểm' }],
      teacherComment: 'Nhận xét',
    })).rejects.toThrow('0 đến 4');
  });

  it('delegates backend total calculation and atomic finalization', async () => {
    vi.spyOn(writtenGradingRepository, 'findReview').mockResolvedValue(review as never);
    vi.spyOn(teacherPolicy, 'requireAssignedSubject').mockResolvedValue({} as never);
    const finalize = vi.spyOn(writtenGradingRepository, 'finalize').mockResolvedValue({
      id: 'submission-1', grading_status: 'GRADED', total_score: 3,
    } as never);

    await writtenGradingService.finalize('teacher-1', 'submission-1', {
      answers: [{ answerId: 'answer-1', earnedPoints: 3, feedback: 'Tốt' }],
      teacherComment: 'Nhận xét',
    });

    expect(finalize).toHaveBeenCalledWith('teacher-1', 'submission-1', {
      answers: [{ answerId: 'answer-1', earnedPoints: 3, feedback: 'Tốt' }],
      teacherComment: 'Nhận xét',
    });
  });
});
