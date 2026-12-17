import { Prisma } from '@prisma/client';
import { prisma } from '../../../lib/prisma.js';
import { enqueueJob, retryFailedJob } from '../../automation/automation-job.repository.js';
import { ConflictError, NotFoundError } from '../../../shared/errors/app-error.js';
import { requireAssignedSubjectForMutation } from '../access/teacher-subject.policy.js';
import { recordLessonScoreAndRefreshProgress } from '../../progress/lesson-progress.repository.js';

export const writtenGradingRepository = {
  async findReview(submissionId: string) {
    return prisma.exerciseSubmission.findUnique({
      where: { id: submissionId },
      include: {
        student: { select: { id: true, full_name: true, username: true } },
        activity: { include: { activity: true } },
        answers: {
          orderBy: { answered_at: 'asc' },
          include: { question: true },
        },
        aiDraft: {
          include: {
            suggestions: {
              include: { citations: true },
            },
          },
        },
      },
    });
  },

  async ensurePendingJob(submissionId: string, gradingVersion: number) {
    await prisma.$transaction(async (tx) => {
      const draft = await tx.exerciseAIDraft.findFirst({
        where: {
          submission_id: submissionId,
          grading_version: gradingVersion,
          status: 'PENDING',
          submission: { grading_status: { not: 'GRADED' }, grading_version: gradingVersion },
        },
        select: { submission_id: true },
      });
      if (!draft) return;
      await enqueueJob(tx, {
        type: 'WRITTEN_GRADING',
        dedupeKey: `written-grading:${submissionId}:${gradingVersion}`,
        payload: { schemaVersion: 1, submissionId, gradingVersion },
        priority: 25,
        maxAttempts: 3,
      });
    });
  },

  async retryFailedDraft(submissionId: string, gradingVersion: number) {
    return prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`
        SELECT "id" FROM "exercise_submissions"
        WHERE "id" = ${submissionId}::uuid FOR UPDATE
      `);
      const draft = await tx.exerciseAIDraft.findFirst({
        where: {
          submission_id: submissionId,
          grading_version: gradingVersion,
          status: 'FAILED',
          submission: { grading_status: { not: 'GRADED' }, grading_version: gradingVersion },
        },
        select: { submission_id: true },
      });
      if (!draft) throw new ConflictError('Chỉ có thể chấm lại bản nháp AI mới nhất đã bị lỗi');

      const dedupeKey = `written-grading:${submissionId}:${gradingVersion}`;
      const requeued = await retryFailedJob(tx, dedupeKey, new Date());
      if (!requeued) {
        const existing = await tx.automationJob.findUnique({
          where: { dedupe_key: dedupeKey }, select: { status: true },
        });
        if (existing) throw new ConflictError('Tác vụ chấm AI không còn ở trạng thái lỗi');
        await enqueueJob(tx, {
          type: 'WRITTEN_GRADING', dedupeKey,
          payload: { schemaVersion: 1, submissionId, gradingVersion },
          priority: 25, maxAttempts: 3,
        });
      }

      return tx.exerciseAIDraft.update({
        where: { submission_id: submissionId },
        data: {
          status: 'PENDING', attempt_id: null, requested_at: new Date(),
          started_at: null, completed_at: null, last_error_code: null,
        },
        select: { status: true, grading_version: true },
      });
    });
  },

  async findSubmissionForAutomation(submissionId: string) {
    return prisma.exerciseSubmission.findUnique({
      where: { id: submissionId },
      include: {
        activity: { include: { activity: true } },
        aiDraft: true,
        answers: {
          include: {
            question: {
              include: {
                citations: {
                  include: {
                    segment: {
                      include: {
                        materialVersion: {
                          include: { material: { include: { lesson: true } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
  },

  async claimDraft(
    submissionId: string,
    gradingVersion: number,
    attemptId: string,
    startedAt: Date
  ): Promise<string | null> {
    const result = await prisma.exerciseAIDraft.updateMany({
      where: {
        submission_id: submissionId,
        grading_version: gradingVersion,
        status: { in: ['PENDING', 'FAILED'] },
        submission: { grading_status: { not: 'GRADED' }, grading_version: gradingVersion },
      },
      data: {
        status: 'PROCESSING',
        attempt_id: attemptId,
        started_at: startedAt,
        completed_at: null,
        last_error_code: null,
      },
    });
    return result.count === 1 ? attemptId : null;
  },

  async finishFailure(input: {
    submissionId: string;
    gradingVersion: number;
    attemptId: string;
    completedAt: Date;
    errorCode: string;
    terminal: boolean;
  }) {
    const result = await prisma.exerciseAIDraft.updateMany({
      where: {
        submission_id: input.submissionId,
        grading_version: input.gradingVersion,
        attempt_id: input.attemptId,
        status: 'PROCESSING',
        submission: { grading_status: { not: 'GRADED' }, grading_version: input.gradingVersion },
      },
      data: {
        status: input.terminal ? 'FAILED' : 'PENDING',
        attempt_id: null,
        completed_at: input.terminal ? input.completedAt : null,
        last_error_code: input.errorCode,
      },
    });
    return { applied: result.count === 1 };
  },

  async saveDraft(input: {
    submissionId: string;
    gradingVersion: number;
    attemptId: string;
    completedAt: Date;
    suggestions: Array<{
      answerId: string;
      status: 'READY' | 'MANUAL_REQUIRED';
      suggestedPoints?: number;
      feedback?: string;
      evidence?: string;
      citations?: Array<{ segmentId: string; excerpt?: string }>;
    }>;
  }) {
    return prisma.$transaction(async (tx) => {
      const draft = await tx.exerciseAIDraft.findFirst({
        where: {
          submission_id: input.submissionId,
          grading_version: input.gradingVersion,
          attempt_id: input.attemptId,
          status: 'PROCESSING',
          submission: { grading_status: { not: 'GRADED' }, grading_version: input.gradingVersion },
        },
        select: { submission_id: true },
      });
      if (!draft) return { applied: false };

      await tx.exerciseAIAnswerSuggestion.deleteMany({
        where: { draft_submission_id: input.submissionId },
      });
      for (const suggestion of input.suggestions) {
        await tx.exerciseAIAnswerSuggestion.create({
          data: {
            draft_submission_id: input.submissionId,
            answer_id: suggestion.answerId,
            status: suggestion.status,
            suggested_points: suggestion.suggestedPoints,
            feedback: suggestion.feedback,
            evidence: suggestion.evidence,
            ...(suggestion.citations?.length ? {
              citations: {
                create: suggestion.citations.map((citation) => ({
                  segment_id: citation.segmentId,
                  excerpt: citation.excerpt,
                })),
              },
            } : {}),
          },
        });
      }
      const updated = await tx.exerciseAIDraft.updateMany({
        where: {
          submission_id: input.submissionId,
          grading_version: input.gradingVersion,
          attempt_id: input.attemptId,
          status: 'PROCESSING',
          submission: { grading_status: { not: 'GRADED' }, grading_version: input.gradingVersion },
        },
        data: {
          status: 'PROCESSED',
          attempt_id: null,
          completed_at: input.completedAt,
          generated_at: input.completedAt,
          last_error_code: null,
        },
      });
      if (updated.count !== 1) throw new Error('Written draft state changed while saving');
      return { applied: true };
    });
  },

  async finalize(
    actorId: string,
    submissionId: string,
    input: {
      answers: Array<{ answerId: string; earnedPoints: number; feedback: string }>;
      teacherComment?: string;
    }
  ) {
    return prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`
        SELECT "id" FROM "exercise_submissions"
        WHERE "id" = ${submissionId}::uuid FOR UPDATE
      `);
      const submission = await tx.exerciseSubmission.findUnique({
        where: { id: submissionId },
        include: {
          activity: { include: { activity: true } },
          answers: { include: { question: true } },
        },
      });
      if (!submission) throw new NotFoundError('Không tìm thấy bài nộp');
      await requireAssignedSubjectForMutation(
        tx, actorId, submission.activity.activity.classroom_subject_id
      );
      if (submission.grading_status === 'GRADED') {
        throw new ConflictError('Bài nộp đã được chốt kết quả');
      }

      const inputByAnswer = new Map(input.answers.map((answer) => [answer.answerId, answer]));
      if (
        inputByAnswer.size !== submission.answers.length ||
        submission.answers.some((answer) => !inputByAnswer.has(answer.id))
      ) {
        throw new ConflictError('Cần chấm đủ tất cả câu trả lời');
      }

      let totalScore = 0;
      const perLesson = new Map<string, { earned: number; maximum: number }>();
      for (const answer of submission.answers) {
        const result = inputByAnswer.get(answer.id);
        if (!result) throw new ConflictError('Thiếu kết quả câu trả lời');
        totalScore += result.earnedPoints;
        const lesson = perLesson.get(answer.question.lesson_id) ?? { earned: 0, maximum: 0 };
        lesson.earned += result.earnedPoints;
        lesson.maximum += Number(answer.question.max_points);
        perLesson.set(answer.question.lesson_id, lesson);
        await tx.studentAnswer.update({
          where: { id: answer.id },
          data: {
            earned_points: result.earnedPoints,
            explanation: result.feedback,
            grading_status: 'GRADED',
          },
        });
      }

      const gradedAt = new Date();
      const updated = await tx.exerciseSubmission.update({
        where: { id: submissionId },
        data: {
          grading_status: 'GRADED', total_score: totalScore, graded_at: gradedAt,
          teacher_comment: input.teacherComment?.trim() || null,
        },
      });

      for (const [lessonId, score] of perLesson) {
        await recordLessonScoreAndRefreshProgress(tx, {
          studentId: submission.student_id,
          classroomSubjectId: submission.activity.activity.classroom_subject_id,
          lessonId,
          stream: 'ASSIGNED',
          earnedPoints: score.earned,
          maxPoints: score.maximum,
          occurredAt: submission.submitted_at,
          gradedAt,
          source: { exerciseSubmissionId: submissionId },
        });
      }
      return updated;
    });
  },
};
