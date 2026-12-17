import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AutomationHandlerError } from '../../../../../../backend/src/modules/automation/automation-handler.js';
import { notebookAnalysisHandler } from '../../../../../../backend/src/modules/automation/handlers/notebook-analysis.handler.js';
import { defaultStorageProvider } from '../../../../../../backend/src/modules/storage/storage-factory.js';
import { notebookCheckRepository } from '../../../../../../backend/src/modules/teacher/notebook-checks/notebook-check.repository.js';
import { notebookSubmissionRepository } from '../../../../../../backend/src/modules/teacher/notebook-checks/notebook-submission.repository.js';
import { notebookAiProvider } from '../../../../../../backend/src/modules/teacher/notebook-checks/notebook-ai-analysis.provider.js';

const payload = {
  schemaVersion: 1 as const,
  submissionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  analysisVersion: 2,
};

const context = {
  jobId: 'job-1',
  attemptCount: 1,
  now: new Date('2026-11-29T12:00:00.000Z'),
};

const submission = {
  id: payload.submissionId,
  status: 'CURRENT',
  analysis_version: 2,
  processing_status: 'PENDING',
  files: [{ storage_key: 'student.png', mime_type: 'image/png' }],
  period: {
    activity: {
      referenceFiles: [{ storage_key: 'reference.png', mime_type: 'image/png' }],
      criteria: [{ id: 'criterion-1', content: 'Đủ ý', order_index: 1 }],
    },
  },
};

describe('notebook analysis automation handler', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('stores a ready draft for the exact current analysis version', async () => {
    vi.spyOn(notebookSubmissionRepository, 'findSubmissionForAutomation').mockResolvedValue(
      submission as never
    );
    vi.spyOn(notebookSubmissionRepository, 'claimSubmissionAnalysis').mockResolvedValue('attempt-1');
    vi.spyOn(defaultStorageProvider, 'open').mockResolvedValue(Buffer.from('image'));
    vi.spyOn(notebookAiProvider, 'analyzeSubmission').mockResolvedValue({
      status: 'READY',
      ocrText: 'Bài làm',
      suggestions: [{ criterionId: 'criterion-1', status: 'RECORDED' }],
    });
    const save = vi
      .spyOn(notebookSubmissionRepository, 'saveAiDraftForAutomation')
      .mockResolvedValue({ applied: true });

    await expect(notebookAnalysisHandler.run(payload, context)).resolves.toBeUndefined();

    expect(save).toHaveBeenCalledWith({
      submissionId: payload.submissionId,
      analysisVersion: 2,
      attemptId: 'attempt-1',
      completedAt: context.now,
      draft: {
        ocrText: 'Bài làm',
        suggestions: [{ criterionId: 'criterion-1', status: 'RECORDED' }],
      },
    });
  });

  it.each([
    ['stale version', { ...submission, analysis_version: 3 }],
    ['finalized submission', { ...submission, status: 'FINALIZED' }],
  ])('discards a %s without calling the provider', async (_label, current) => {
    vi.spyOn(notebookSubmissionRepository, 'findSubmissionForAutomation').mockResolvedValue(
      current as never
    );
    const analyze = vi.spyOn(notebookAiProvider, 'analyzeSubmission');

    await expect(notebookAnalysisHandler.run(payload, context)).resolves.toBeUndefined();
    expect(analyze).not.toHaveBeenCalled();
  });

  it('keeps the submission pending while an automatic provider retry remains', async () => {
    vi.spyOn(notebookSubmissionRepository, 'findSubmissionForAutomation').mockResolvedValue(
      submission as never
    );
    vi.spyOn(notebookSubmissionRepository, 'claimSubmissionAnalysis').mockResolvedValue('attempt-1');
    vi.spyOn(defaultStorageProvider, 'open').mockResolvedValue(Buffer.from('image'));
    vi.spyOn(notebookAiProvider, 'analyzeSubmission').mockResolvedValue({ status: 'FAILED' });
    const fail = vi
      .spyOn(notebookSubmissionRepository, 'finishSubmissionAnalysisFailure')
      .mockResolvedValue({ applied: true });

    await expect(notebookAnalysisHandler.run(payload, context)).rejects.toMatchObject({
      code: 'NOTEBOOK_ANALYSIS_PROVIDER_FAILED',
      retryable: true,
    } satisfies Partial<AutomationHandlerError>);
    expect(fail).toHaveBeenCalledWith(expect.objectContaining({ terminal: false }));
  });

  it('marks the latest version failed after the automatic retry budget is exhausted', async () => {
    vi.spyOn(notebookSubmissionRepository, 'findSubmissionForAutomation').mockResolvedValue(
      submission as never
    );
    vi.spyOn(notebookSubmissionRepository, 'claimSubmissionAnalysis').mockResolvedValue('attempt-3');
    vi.spyOn(defaultStorageProvider, 'open').mockResolvedValue(Buffer.from('image'));
    vi.spyOn(notebookAiProvider, 'analyzeSubmission').mockResolvedValue({ status: 'FAILED' });
    const fail = vi
      .spyOn(notebookSubmissionRepository, 'finishSubmissionAnalysisFailure')
      .mockResolvedValue({ applied: true });

    await expect(
      notebookAnalysisHandler.run(payload, { ...context, attemptCount: 3 })
    ).rejects.toMatchObject({ retryable: false } satisfies Partial<AutomationHandlerError>);
    expect(fail).toHaveBeenCalledWith(expect.objectContaining({ terminal: true }));
  });

  it('fails permanently when the current submission has no image', async () => {
    vi.spyOn(notebookSubmissionRepository, 'findSubmissionForAutomation').mockResolvedValue({
      ...submission,
      files: [],
    } as never);
    const fail = vi
      .spyOn(notebookSubmissionRepository, 'failUnclaimableSubmissionAnalysis')
      .mockResolvedValue({ applied: true });

    await expect(notebookAnalysisHandler.run(payload, context)).rejects.toMatchObject({
      code: 'NOTEBOOK_ANALYSIS_FILES_MISSING',
      retryable: false,
    } satisfies Partial<AutomationHandlerError>);
    expect(fail).toHaveBeenCalled();
  });

  it('rejects suggestions that cite an unknown criterion', async () => {
    vi.spyOn(notebookSubmissionRepository, 'findSubmissionForAutomation').mockResolvedValue(
      submission as never
    );
    vi.spyOn(notebookSubmissionRepository, 'claimSubmissionAnalysis').mockResolvedValue('attempt-1');
    vi.spyOn(defaultStorageProvider, 'open').mockResolvedValue(Buffer.from('image'));
    vi.spyOn(notebookAiProvider, 'analyzeSubmission').mockResolvedValue({
      status: 'READY',
      suggestions: [{ criterionId: 'unknown', status: 'RECORDED' }],
    });
    vi.spyOn(notebookSubmissionRepository, 'finishSubmissionAnalysisFailure').mockResolvedValue({
      applied: true,
    });

    await expect(notebookAnalysisHandler.run(payload, context)).rejects.toMatchObject({
      code: 'NOTEBOOK_ANALYSIS_INVALID_OUTPUT',
      retryable: false,
    } satisfies Partial<AutomationHandlerError>);
  });
});
