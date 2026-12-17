import { BadRequestError, ConflictError, NotFoundError } from '../../../shared/errors/app-error.js';
import { requireAssignedSubject } from '../access/teacher-subject.policy.js';
import type { FinalizeWrittenSubmissionInput } from './written-grading.schemas.js';
import { writtenGradingRepository } from './written-grading.repository.js';

async function authorizedReview(actorId: string, submissionId: string) {
  const review = await writtenGradingRepository.findReview(submissionId);
  if (!review) throw new NotFoundError('Không tìm thấy bài nộp');
  await requireAssignedSubject(actorId, review.activity.activity.classroom_subject_id);
  return review;
}

export const writtenGradingService = {
  async getReview(actorId: string, submissionId: string) {
    const review = await authorizedReview(actorId, submissionId);
    if (
      review.grading_status !== 'GRADED' &&
      review.aiDraft?.status === 'PENDING' &&
      review.aiDraft.grading_version === review.grading_version
    ) {
      await writtenGradingRepository.ensurePendingJob(submissionId, review.grading_version);
    }
    return review;
  },

  async retry(actorId: string, submissionId: string) {
    const review = await authorizedReview(actorId, submissionId);
    if (
      review.grading_status === 'GRADED' ||
      !review.aiDraft ||
      review.aiDraft.grading_version !== review.grading_version ||
      review.aiDraft.status !== 'FAILED'
    ) {
      throw new ConflictError('Chỉ có thể chấm lại bản nháp AI mới nhất đã bị lỗi');
    }
    const retried = await writtenGradingRepository.retryFailedDraft(
      submissionId,
      review.grading_version
    );
    return { status: retried.status, gradingVersion: retried.grading_version };
  },

  async finalize(
    actorId: string,
    submissionId: string,
    input: FinalizeWrittenSubmissionInput
  ) {
    const review = await authorizedReview(actorId, submissionId);
    const answersById = new Map(review.answers.map((answer) => [answer.id, answer]));
    if (input.answers.length !== answersById.size || new Set(input.answers.map((a) => a.answerId)).size !== input.answers.length) {
      throw new BadRequestError('Cần chấm đúng một lần cho tất cả câu trả lời');
    }
    for (const result of input.answers) {
      const answer = answersById.get(result.answerId);
      if (!answer) throw new BadRequestError('Câu trả lời không thuộc bài nộp');
      const maximum = Number(answer.question.max_points);
      if (result.earnedPoints > maximum) {
        throw new BadRequestError(`Điểm phải từ 0 đến ${maximum}`);
      }
    }

    if (review.grading_status === 'GRADED') {
      const sameAnswers = input.answers.every((result) => {
        const answer = answersById.get(result.answerId);
        return answer && Number(answer.earned_points) === result.earnedPoints &&
          (answer.explanation ?? '') === result.feedback;
      });
      const sameComment = (review.teacher_comment ?? '') === (input.teacherComment?.trim() ?? '');
      if (sameAnswers && sameComment) return review;
      throw new ConflictError('Bài nộp đã được chốt với kết quả khác');
    }

    return writtenGradingRepository.finalize(actorId, submissionId, input);
  },
};
