import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { AutomationHandlerError, type AutomationHandler } from '../automation-handler.js';
import {
  notebookAnalysisPayloadSchema,
  type NotebookAnalysisPayload,
} from '../automation-job.payloads.js';
import { defaultStorageProvider } from '../../storage/storage-factory.js';
import { notebookSubmissionRepository } from '../../teacher/notebook-checks/notebook-submission.repository.js';
import { notebookAiProvider } from '../../teacher/notebook-checks/notebook-ai-analysis.provider.js';
import { registerAutomationHandler } from '../automation-registry.js';

const AUTOMATIC_ATTEMPT_BUDGET = 3;

async function openImages(files: Array<{ storage_key: string; mime_type: string }>) {
  return Promise.all(
    files.map(async (file) => ({
      buffer: await defaultStorageProvider.open(file.storage_key),
      mimeType: file.mime_type,
    }))
  );
}

export const notebookAnalysisHandler: AutomationHandler<NotebookAnalysisPayload> = {
  schema: notebookAnalysisPayloadSchema,

  async run(payload, context) {
    const submission = await notebookSubmissionRepository.findSubmissionForAutomation(
      payload.submissionId
    );
    if (!submission) return;
    if (
      submission.analysis_version !== payload.analysisVersion ||
      submission.status === 'FINALIZED'
    ) {
      return;
    }

    if (submission.files.length === 0) {
      await notebookSubmissionRepository.failUnclaimableSubmissionAnalysis({
        submissionId: payload.submissionId,
        analysisVersion: payload.analysisVersion,
        completedAt: context.now,
      });
      throw new AutomationHandlerError('NOTEBOOK_ANALYSIS_FILES_MISSING', false);
    }

    const attemptId = randomUUID();
    const claimed = await notebookSubmissionRepository.claimSubmissionAnalysis(
      payload.submissionId,
      payload.analysisVersion,
      attemptId,
      context.now
    );
    if (!claimed) {
      throw new AutomationHandlerError('NOTEBOOK_ANALYSIS_CLAIM_UNAVAILABLE', true);
    }

    const terminalFailure = context.attemptCount >= AUTOMATIC_ATTEMPT_BUDGET;
    const fail = async (code: string, retryable: boolean) => {
      await notebookSubmissionRepository.finishSubmissionAnalysisFailure({
        submissionId: payload.submissionId,
        analysisVersion: payload.analysisVersion,
        attemptId: claimed,
        completedAt: context.now,
        terminal: !retryable || terminalFailure,
      });
      throw new AutomationHandlerError(code, retryable && !terminalFailure);
    };

    try {
      const criteria = submission.period.activity.criteria.map((criterion) => ({
        id: criterion.id,
        content: criterion.content,
        orderIndex: criterion.order_index,
      }));
      const [referenceFiles, submissionFiles] = await Promise.all([
        openImages(submission.period.activity.referenceFiles),
        openImages(submission.files),
      ]);
      const result = await notebookAiProvider.analyzeSubmission({
        submissionId: submission.id,
        referenceFiles,
        submissionFiles,
        criteria,
      });

      if (result.status !== 'READY') {
        await fail(
          result.status === 'UNAVAILABLE'
            ? 'NOTEBOOK_ANALYSIS_PROVIDER_UNAVAILABLE'
            : 'NOTEBOOK_ANALYSIS_PROVIDER_FAILED',
          result.status !== 'UNAVAILABLE'
        );
      }

      const criterionIds = new Set(criteria.map((criterion) => criterion.id));
      const suggestions = result.suggestions ?? [];
      if (suggestions.some((suggestion) => !criterionIds.has(suggestion.criterionId))) {
        await fail('NOTEBOOK_ANALYSIS_INVALID_OUTPUT', false);
      }

      const saved = await notebookSubmissionRepository.saveAiDraftForAutomation({
        submissionId: payload.submissionId,
        analysisVersion: payload.analysisVersion,
        attemptId: claimed,
        completedAt: context.now,
        draft: {
          ocrText: result.ocrText,
          suggestions: suggestions as unknown as Prisma.InputJsonValue,
        },
      });
      if (!saved.applied) return;
    } catch (error) {
      if (error instanceof AutomationHandlerError) throw error;
      await fail('NOTEBOOK_ANALYSIS_PROVIDER_ERROR', true);
    }
  },
};

export function registerNotebookAnalysisAutomation(): void {
  registerAutomationHandler('NOTEBOOK_ANALYSIS', notebookAnalysisHandler);
}
