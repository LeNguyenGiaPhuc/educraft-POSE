import { Prisma } from '@prisma/client';
import { prisma } from '../../../lib/prisma.js';
import { enqueueJob, retryFailedJob } from '../../automation/automation-job.repository.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../../shared/errors/app-error.js';
import { requireAssignedSubjectForMutation } from '../access/teacher-subject.policy.js';
import type { FinalizeSubmissionInput } from './notebook-check.schemas.js';

async function lockSubmissionRow(tx: Prisma.TransactionClient, submissionId: string): Promise<void> {
  await tx.$queryRaw(Prisma.sql`
    SELECT "id"
    FROM "notebook_submissions"
    WHERE "id" = ${submissionId}::uuid
    FOR UPDATE
  `);
}

export const notebookSubmissionRepository = {
  async findSubmissionForReview(
    submissionId: string,
    client: Pick<Prisma.TransactionClient, 'notebookSubmission'> = prisma
  ) {
    return client.notebookSubmission.findUnique({
      where: { id: submissionId },
      include: {
        period: {
          include: {
            activity: {
              include: {
                activity: true,
                referenceFiles: {
                  orderBy: { sort_order: 'asc' },
                  select: {
                    id: true,
                    storage_key: true,
                    mime_type: true,
                    byte_size: true,
                    sort_order: true,
                  },
                },
                criteria: {
                  orderBy: { order_index: 'asc' },
                },
              },
            },
          },
        },
        files: {
          orderBy: { sort_order: 'asc' },
        },
        aiDraft: true,
        assessment: {
          include: {
            results: {
              include: {
                criterion: true,
              },
            },
          },
        },
        student: {
          select: {
            id: true,
            full_name: true,
            username: true,
          },
        },
      },
    });
  },

  async findSubmissionForAutomation(submissionId: string) {
    return prisma.notebookSubmission.findUnique({
      where: { id: submissionId },
      include: {
        files: { orderBy: { sort_order: 'asc' } },
        period: {
          include: {
            activity: {
              include: {
                referenceFiles: { orderBy: { sort_order: 'asc' } },
                criteria: { orderBy: { order_index: 'asc' } },
              },
            },
          },
        },
      },
    });
  },

  async ensurePendingAnalysisJob(submissionId: string, analysisVersion: number) {
    await prisma.$transaction(async (tx) => {
      const submission = await tx.notebookSubmission.findFirst({
        where: {
          id: submissionId,
          analysis_version: analysisVersion,
          processing_status: 'PENDING',
          status: { not: 'FINALIZED' },
        },
        select: { id: true },
      });
      if (!submission) return;

      await tx.notebookSubmission.updateMany({
        where: { id: submissionId, analysis_requested_at: null },
        data: { analysis_requested_at: new Date() },
      });
      await enqueueJob(tx, {
        type: 'NOTEBOOK_ANALYSIS',
        dedupeKey: `notebook-analysis:${submissionId}:${analysisVersion}`,
        payload: { schemaVersion: 1, submissionId, analysisVersion },
        priority: 25,
        maxAttempts: 3,
      });
    });
  },

  async retryFailedSubmissionAnalysis(submissionId: string, analysisVersion: number) {
    return prisma.$transaction(async (tx) => {
      await lockSubmissionRow(tx, submissionId);
      const submission = await tx.notebookSubmission.findUnique({
        where: { id: submissionId },
        select: {
          status: true,
          processing_status: true,
          analysis_version: true,
        },
      });
      if (
        !submission ||
        submission.status === 'FINALIZED' ||
        submission.analysis_version !== analysisVersion ||
        submission.processing_status !== 'FAILED'
      ) {
        throw new ConflictError('Chỉ có thể phân tích lại phiên bản mới nhất đã bị lỗi');
      }

      const dedupeKey = `notebook-analysis:${submissionId}:${analysisVersion}`;
      const requeued = await retryFailedJob(tx, dedupeKey, new Date());
      if (!requeued) {
        const existingJob = await tx.automationJob.findUnique({
          where: { dedupe_key: dedupeKey },
          select: { status: true },
        });
        if (existingJob) {
          throw new ConflictError('Tác vụ phân tích không còn ở trạng thái lỗi');
        }
        await enqueueJob(tx, {
          type: 'NOTEBOOK_ANALYSIS',
          dedupeKey,
          payload: { schemaVersion: 1, submissionId, analysisVersion },
          priority: 25,
          maxAttempts: 3,
        });
      }

      return tx.notebookSubmission.update({
        where: { id: submissionId },
        data: {
          processing_status: 'PENDING',
          analysis_attempt_id: null,
          analysis_requested_at: new Date(),
          analysis_started_at: null,
          analysis_completed_at: null,
        },
        select: { processing_status: true, analysis_version: true },
      });
    });
  },

  async claimSubmissionAnalysis(
    submissionId: string,
    analysisVersion: number,
    attemptId: string,
    startedAt: Date
  ): Promise<string | null> {
    const result = await prisma.notebookSubmission.updateMany({
      where: {
        id: submissionId,
        analysis_version: analysisVersion,
        status: { not: 'FINALIZED' },
        processing_status: { in: ['PENDING', 'FAILED'] },
      },
      data: {
        processing_status: 'PROCESSING',
        analysis_attempt_id: attemptId,
        analysis_started_at: startedAt,
        analysis_completed_at: null,
      },
    });

    return result.count === 1 ? attemptId : null;
  },

  async failUnclaimableSubmissionAnalysis(input: {
    submissionId: string;
    analysisVersion: number;
    completedAt: Date;
  }) {
    const result = await prisma.notebookSubmission.updateMany({
      where: {
        id: input.submissionId,
        analysis_version: input.analysisVersion,
        status: { not: 'FINALIZED' },
      },
      data: {
        processing_status: 'FAILED',
        analysis_attempt_id: null,
        analysis_completed_at: input.completedAt,
      },
    });
    return { applied: result.count === 1 };
  },

  async finishSubmissionAnalysisFailure(input: {
    submissionId: string;
    analysisVersion: number;
    attemptId: string;
    completedAt: Date;
    terminal: boolean;
  }) {
    const result = await prisma.notebookSubmission.updateMany({
      where: {
        id: input.submissionId,
        analysis_version: input.analysisVersion,
        analysis_attempt_id: input.attemptId,
        processing_status: 'PROCESSING',
        status: { not: 'FINALIZED' },
      },
      data: {
        processing_status: input.terminal ? 'FAILED' : 'PENDING',
        analysis_attempt_id: null,
        analysis_completed_at: input.terminal ? input.completedAt : null,
      },
    });
    return { applied: result.count === 1 };
  },

  async saveAiDraftForAutomation(input: {
    submissionId: string;
    analysisVersion: number;
    attemptId: string;
    completedAt: Date;
    draft: { ocrText?: string; suggestions: Prisma.InputJsonValue };
  }) {
    return prisma.$transaction(async (tx) => {
      const statusUpdate = await tx.notebookSubmission.updateMany({
        where: {
          id: input.submissionId,
          analysis_version: input.analysisVersion,
          analysis_attempt_id: input.attemptId,
          processing_status: 'PROCESSING',
          status: { not: 'FINALIZED' },
        },
        data: {
          processing_status: 'PROCESSED',
          analysis_attempt_id: null,
          analysis_completed_at: input.completedAt,
        },
      });
      if (statusUpdate.count !== 1) return { applied: false };

      await tx.notebookAIDraft.upsert({
        where: { submission_id: input.submissionId },
        create: {
          submission_id: input.submissionId,
          analysis_version: input.analysisVersion,
          ocr_text: input.draft.ocrText ?? null,
          suggestions: input.draft.suggestions,
          generated_at: input.completedAt,
        },
        update: {
          analysis_version: input.analysisVersion,
          ocr_text: input.draft.ocrText ?? null,
          suggestions: input.draft.suggestions,
          generated_at: input.completedAt,
        },
      });

      return { applied: true };
    });
  },

  async findSubmissionFileForDownload(submissionId: string, fileId: string) {
    return prisma.notebookSubmissionFile.findFirst({
      where: {
        id: fileId,
        submission_id: submissionId,
      },
      select: {
        storage_key: true,
        mime_type: true,
        submission: {
          select: {
            period: {
              select: {
                activity: {
                  select: {
                    activity: {
                      select: { classroom_subject_id: true },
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

  async finalizeSubmissionAtomically(
    actorId: string,
    submissionId: string,
    input: FinalizeSubmissionInput
  ) {
    return prisma.$transaction(async (tx) => {
      const initialSubmission = await this.findSubmissionForReview(submissionId, tx);

      if (!initialSubmission) {
        throw new NotFoundError('Không tìm thấy bài nộp');
      }

      await requireAssignedSubjectForMutation(
        tx,
        actorId,
        initialSubmission.period.activity.activity.classroom_subject_id
      );

      await lockSubmissionRow(tx, submissionId);
      const submission = await this.findSubmissionForReview(submissionId, tx);

      if (!submission) {
        throw new NotFoundError('Không tìm thấy bài nộp');
      }

      // Invariant: Only LOCKED submissions can be finalized
      if (submission.status !== 'LOCKED' && submission.status !== 'FINALIZED') {
        throw new ConflictError(
          'Chỉ có thể chốt đánh giá cho bài nộp đã bị khóa (LOCKED)'
        );
      }

      const criterionIds = submission.period.activity.criteria.map((criterion) => criterion.id);
      const submittedCriterionIds = new Set(input.results.map((result) => result.criterionId));
      if (
        input.results.length !== criterionIds.length ||
        submittedCriterionIds.size !== input.results.length ||
        criterionIds.some((criterionId) => !submittedCriterionIds.has(criterionId))
      ) {
        throw new BadRequestError(
          'Kết quả đánh giá phải có đúng một dòng cho mỗi tiêu chí của hoạt động'
        );
      }

      // If already finalized, check idempotency
      if (submission.status === 'FINALIZED' && submission.assessment) {
        const existingResults = submission.assessment.results;
        const matchesOverallComment =
          (submission.assessment.teacher_comment ?? null) ===
          (input.teacherComment ?? null);

        let matchesResults = existingResults.length === input.results.length;
        if (matchesResults) {
          for (const item of input.results) {
            const matched = existingResults.find((r) => r.criterion_id === item.criterionId);
            if (!matched || matched.status !== item.status || (matched.note ?? null) !== (item.note ?? null)) {
              matchesResults = false;
              break;
            }
          }
        }

        if (matchesOverallComment && matchesResults) {
          return submission.assessment;
        }

        throw new ConflictError(
          'Bài nộp đã được chốt đánh giá trước đó với kết quả khác; không thể ghi đè'
        );
      }

      const now = new Date();
      const assessment = await tx.notebookAssessment.create({
        data: {
          submission_id: submissionId,
          evaluator_id: actorId,
          teacher_comment: input.teacherComment ?? null,
          reviewed_at: now,
        },
      });

      for (const res of input.results) {
        await tx.criterionResult.create({
          data: {
            assessment_id: assessment.id,
            criterion_id: res.criterionId,
            status: res.status,
            note: res.note ?? null,
          },
        });
      }

      await tx.notebookSubmission.update({
        where: { id: submissionId },
        data: {
          status: 'FINALIZED',
          locked_at: submission.locked_at ?? now,
        },
      });

      return tx.notebookAssessment.findUnique({
        where: { id: assessment.id },
        include: {
          results: {
            include: {
              criterion: true,
            },
          },
        },
      });
    });
  },
};
