import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { recordLessonScoreAndRefreshProgress } from '../progress/lesson-progress.repository.js';
import { enqueueJob, retryFailedJob } from '../automation/automation-job.repository.js';
import { ConflictError, NotFoundError, ForbiddenError } from '../../shared/errors/app-error.js';

const PROCESSING_LEASE_MS = 5 * 60_000;

export type SelfPracticeWrittenSuggestion = {
  answerId: string;
  questionId: string;
  suggestedPoints: number;
  feedback: string;
  evidence: string;
  citations: Array<{ segmentId: string; excerpt?: string }>;
};

export const selfPracticeWrittenGradingRepository = {
  async retryFailed(studentId: string, sessionId: string, now: Date) {
    return prisma.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`
        SELECT "id" FROM "self_practice_sessions"
        WHERE "id" = ${sessionId}::uuid AND "student_id" = ${studentId}::uuid
        FOR UPDATE
      `);
      const session = await tx.selfPracticeSession.findFirst({
        where: { id: sessionId, student_id: studentId },
        select: { id: true, status: true, exercise_type: true, submitted_at: true, classroom_subject_id: true },
      });
      if (!session) throw new NotFoundError('Không tìm thấy phiên tự ôn');
      if (session.exercise_type !== 'WRITTEN' || !session.submitted_at) {
        throw new ConflictError('Chỉ có thể chấm lại phiên tự luận đã nộp');
      }
      if (session.status !== 'FAILED') {
        throw new ConflictError('Chỉ có thể chấm lại phiên tự luận đã lỗi');
      }

      const currentMembership = await tx.classroomEnrollment.findFirst({
        where: { student_id: studentId, left_at: null, classroom: { status: 'ACTIVE', classroomSubjects: { some: { id: session.classroom_subject_id } } } },
        select: { id: true },
      });
      if (!currentMembership) throw new ForbiddenError('Chỉ có thể yêu cầu chấm lại bài tự ôn của lớp hiện tại');

      const dedupeKey = `self-practice-written-grading:${sessionId}`;
      const requeued = await retryFailedJob(tx, dedupeKey, now);
      if (!requeued) {
        const existing = await tx.automationJob.findUnique({ where: { dedupe_key: dedupeKey }, select: { status: true } });
        if (existing) throw new ConflictError('Tác vụ chấm AI không còn ở trạng thái lỗi');
        await enqueueJob(tx, {
          type: 'SELF_PRACTICE_WRITTEN_GRADING', dedupeKey,
          payload: { schemaVersion: 1, sessionId }, priority: 25, maxAttempts: 3,
        });
      }
      await tx.selfPracticeSession.update({
        where: { id: sessionId },
        data: {
          status: 'PENDING', grading_attempt_id: null, grading_requested_at: now,
          grading_started_at: null, grading_completed_at: null, last_grading_error_code: null,
          completed_at: null, total_score: null,
        },
      });
      await tx.studentAnswer.updateMany({
        where: { self_practice_session_id: sessionId },
        data: { grading_status: 'PENDING', earned_points: null, explanation: null },
      });
      await tx.answerCitation.deleteMany({ where: { answer: { self_practice_session_id: sessionId } } });
      return { id: sessionId, status: 'PENDING' as const };
    });
  },

  async findForAutomation(sessionId: string) {
    return prisma.selfPracticeSession.findUnique({
      where: { id: sessionId },
      include: {
        questions: {
          orderBy: { sort_order: 'asc' },
          include: {
            citations: {
              include: {
                segment: {
                  include: {
                    materialVersion: {
                      include: {
                        material: {
                          include: { lesson: { select: { classroom_subject_id: true } } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        answers: {
          include: { question: true },
          orderBy: { answered_at: 'asc' },
        },
      },
    });
  },

  async claimAttempt(sessionId: string, startedAt: Date, leaseMs = PROCESSING_LEASE_MS): Promise<string | null> {
    const attemptId = randomUUID();
    const safeLeaseMs = Math.max(1_000, Math.floor(leaseMs));
    const strandedBefore = new Date(startedAt.getTime() - safeLeaseMs);
    const result = await prisma.selfPracticeSession.updateMany({
      where: {
        id: sessionId,
        submitted_at: { not: null },
        OR: [
          { status: { in: ['PENDING', 'FAILED'] } },
          { status: 'PROCESSING', grading_started_at: { lt: strandedBefore } },
        ],
      },
      data: {
        status: 'PROCESSING',
        grading_attempt_id: attemptId,
        grading_started_at: startedAt,
        grading_completed_at: null,
        last_grading_error_code: null,
      },
    });
    return result.count === 1 ? attemptId : null;
  },

  async saveResult(input: {
    sessionId: string;
    attemptId: string;
    completedAt: Date;
    suggestions: SelfPracticeWrittenSuggestion[];
  }): Promise<{ applied: boolean }> {
    return prisma.$transaction(async (tx) => {
      // Fence the whole result transaction.  Without a row lock, a reclaimed
      // worker can replace grading_attempt_id after this read and the stale
      // worker could still write answers/citations before its final CAS fails.
      await tx.$queryRaw(Prisma.sql`
        SELECT "id" FROM "self_practice_sessions"
        WHERE "id" = ${input.sessionId}::uuid
        FOR UPDATE
      `);
      const session = await tx.selfPracticeSession.findFirst({
        where: {
          id: input.sessionId,
          grading_attempt_id: input.attemptId,
          status: 'PROCESSING',
          submitted_at: { not: null },
        },
        include: {
          answers: { include: { question: true } },
        },
      });
      if (!session) return { applied: false };

      const suggestionsByAnswer = new Map(input.suggestions.map((suggestion) => [suggestion.answerId, suggestion]));
      if (
        suggestionsByAnswer.size !== session.answers.length ||
        session.answers.some((answer) => !suggestionsByAnswer.has(answer.id))
      ) {
        throw new Error('Self-practice grading result is incomplete');
      }

      const perLesson = new Map<string, { earned: number; maximum: number }>();
      for (const answer of session.answers) {
        const suggestion = suggestionsByAnswer.get(answer.id);
        if (!suggestion) throw new Error('Self-practice grading answer is missing');
        const feedback = suggestion.evidence.trim()
          ? `${suggestion.feedback.trim()}\n\nBằng chứng AI: ${suggestion.evidence.trim()}`
          : suggestion.feedback.trim();
        await tx.studentAnswer.update({
          where: { id: answer.id },
          data: {
            earned_points: suggestion.suggestedPoints,
            explanation: feedback,
            grading_status: 'GRADED',
          },
        });
        await tx.answerCitation.deleteMany({ where: { answer_id: answer.id } });
        if (suggestion.citations.length > 0) {
          await tx.answerCitation.createMany({
            data: suggestion.citations.map((citation) => ({
              answer_id: answer.id,
              segment_id: citation.segmentId,
              excerpt: citation.excerpt,
            })),
            skipDuplicates: true,
          });
        }
        const score = perLesson.get(answer.question.lesson_id) ?? { earned: 0, maximum: 0 };
        score.earned += suggestion.suggestedPoints;
        score.maximum += Number(answer.question.max_points);
        perLesson.set(answer.question.lesson_id, score);
      }

      const totalScore = input.suggestions.reduce((total, suggestion) => total + suggestion.suggestedPoints, 0);
      const updated = await tx.selfPracticeSession.updateMany({
        where: { id: input.sessionId, grading_attempt_id: input.attemptId, status: 'PROCESSING' },
        data: {
          status: 'GRADED',
          total_score: totalScore,
          completed_at: input.completedAt,
          grading_completed_at: input.completedAt,
          grading_attempt_id: null,
          last_grading_error_code: null,
        },
      });
      if (updated.count !== 1) return { applied: false };

      const occurredAt = session.submitted_at ?? input.completedAt;
      for (const [lessonId, score] of perLesson) {
        await recordLessonScoreAndRefreshProgress(tx, {
          studentId: session.student_id,
          classroomSubjectId: session.classroom_subject_id,
          lessonId,
          stream: 'SELF_PRACTICE',
          earnedPoints: score.earned,
          maxPoints: score.maximum,
          occurredAt,
          gradedAt: input.completedAt,
          source: { selfPracticeSessionId: input.sessionId },
        });
      }
      return { applied: true };
    });
  },

  async finishFailure(input: {
    sessionId: string;
    attemptId: string;
    completedAt: Date;
    errorCode: string;
    terminal: boolean;
  }): Promise<{ applied: boolean }> {
    return prisma.$transaction(async (tx) => {
      const updated = await tx.selfPracticeSession.updateMany({
        where: { id: input.sessionId, grading_attempt_id: input.attemptId, status: 'PROCESSING' },
        data: {
          status: input.terminal ? 'FAILED' : 'PENDING',
          grading_attempt_id: null,
          grading_started_at: null,
          grading_completed_at: input.terminal ? input.completedAt : null,
          last_grading_error_code: input.errorCode,
        },
      });
      if (updated.count !== 1) return { applied: false };
      await tx.studentAnswer.updateMany({
        where: { self_practice_session_id: input.sessionId },
        data: { grading_status: input.terminal ? 'FAILED' : 'PENDING' },
      });
      return { applied: true };
    });
  },
};
