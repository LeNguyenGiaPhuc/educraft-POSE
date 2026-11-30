import { randomUUID } from 'node:crypto';
import { AutomationHandlerError, type AutomationHandler } from '../automation-handler.js';
import {
  writtenGradingPayloadSchema,
  type WrittenGradingPayload,
} from '../payloads/written-grading.payload.js';
import { evaluateWrittenEligibility } from '../../teacher/written-grading/written-grading-eligibility.js';
import { writtenGradingRepository } from '../../teacher/written-grading/written-grading.repository.js';
import { writtenGradingProvider } from '../../teacher/written-grading/written-grading.provider.js';
import { registerAutomationHandler } from '../automation-registry.js';

const AUTOMATIC_ATTEMPT_BUDGET = 3;

export const writtenGradingHandler: AutomationHandler<WrittenGradingPayload> = {
  schema: writtenGradingPayloadSchema,

  async run(payload, context) {
    const submission = await writtenGradingRepository.findSubmissionForAutomation(
      payload.submissionId
    );
    if (
      !submission ||
      submission.grading_version !== payload.gradingVersion ||
      submission.grading_status === 'GRADED' ||
      submission.aiDraft?.grading_version !== payload.gradingVersion
    ) {
      return;
    }

    const attemptId = randomUUID();
    const claimed = await writtenGradingRepository.claimDraft(
      payload.submissionId,
      payload.gradingVersion,
      attemptId,
      context.now
    );
    if (!claimed) throw new AutomationHandlerError('WRITTEN_GRADING_CLAIM_UNAVAILABLE', true);

    const manualSuggestions: Array<{
      answerId: string;
      status: 'MANUAL_REQUIRED';
      feedback: string;
    }> = [];
    const eligibleAnswers = submission.answers.flatMap((answer) => {
      const candidates = answer.question.citations.map(({ segment }) => ({
        segmentId: segment.id,
        segmentStatus: segment.processing_status,
        versionStatus: segment.materialVersion.processing_status,
        publishedAt: segment.materialVersion.published_at,
        materialStatus: segment.materialVersion.material.status,
        sourceClassroomSubjectId:
          segment.materialVersion.material.lesson.classroom_subject_id,
      }));
      const eligibility = evaluateWrittenEligibility({
        markingCriteria: answer.question.marking_criteria,
        classroomSubjectId: submission.activity.activity.classroom_subject_id,
        sources: candidates,
      });
      if (!eligibility.eligible) {
        manualSuggestions.push({
          answerId: answer.id,
          status: 'MANUAL_REQUIRED',
          feedback: eligibility.reason,
        });
        return [];
      }

      const allowedIds = new Set(eligibility.segmentIds);
      return [{
        answerId: answer.id,
        questionId: answer.question.id,
        prompt: answer.question.prompt,
        answer: answer.answer,
        maxPoints: Number(answer.question.max_points),
        markingCriteria: answer.question.marking_criteria?.trim() ?? '',
        segments: answer.question.citations
          .map(({ segment }) => segment)
          .filter((segment) => allowedIds.has(segment.id))
          .map((segment) => ({
            id: segment.id,
            content: segment.content,
            positionLabel: segment.position_label,
          })),
      }];
    });

    try {
      const result = eligibleAnswers.length > 0
        ? await writtenGradingProvider.grade({ answers: eligibleAnswers })
        : { suggestions: [] };
      const aiSuggestions = result.suggestions.map((suggestion) => ({
        answerId: suggestion.answerId,
        status: 'READY' as const,
        suggestedPoints: suggestion.suggestedPoints,
        feedback: suggestion.feedback,
        evidence: suggestion.evidence,
        citations: suggestion.citations,
      }));
      await writtenGradingRepository.saveDraft({
        submissionId: payload.submissionId,
        gradingVersion: payload.gradingVersion,
        attemptId: claimed,
        completedAt: context.now,
        suggestions: [...aiSuggestions, ...manualSuggestions],
      });
    } catch (error) {
      const code = error instanceof Error && 'code' in error && typeof error.code === 'string'
        ? error.code
        : 'WRITTEN_GRADING_PROVIDER_ERROR';
      const retryableProviderError = ![
        'AI_PROVIDER_UNAVAILABLE',
      ].includes(code);
      const retryable = retryableProviderError && context.attemptCount < AUTOMATIC_ATTEMPT_BUDGET;
      await writtenGradingRepository.finishFailure({
        submissionId: payload.submissionId,
        gradingVersion: payload.gradingVersion,
        attemptId: claimed,
        completedAt: context.now,
        errorCode: code,
        terminal: !retryable,
      });
      throw new AutomationHandlerError(code, retryable);
    }
  },
};

export function registerWrittenGradingAutomation(): void {
  registerAutomationHandler('WRITTEN_GRADING', writtenGradingHandler);
}
