import { AutomationHandlerError, type AutomationHandler } from '../automation-handler.js';
import {
  selfPracticeWrittenGradingPayloadSchema,
  type SelfPracticeWrittenGradingPayload,
} from '../payloads/self-practice-written-grading.payload.js';
import { evaluateSelfPracticeWrittenEligibility } from '../../student/self-practice-written-grading.eligibility.js';
import {
  selfPracticeWrittenGradingRepository,
  type SelfPracticeWrittenSuggestion,
} from '../../student/self-practice-written-grading.repository.js';
import { writtenGradingProvider } from '../../teacher/written-grading/written-grading.provider.js';
import { registerAutomationHandler } from '../automation-registry.js';

const AUTOMATIC_ATTEMPT_BUDGET = 3;
const TERMINAL_PROVIDER_ERRORS = new Set(['AI_PROVIDER_UNAVAILABLE']);

function errorCode(error: unknown): string {
  return error instanceof Error && 'code' in error && typeof error.code === 'string'
    ? error.code
    : 'SELF_PRACTICE_WRITTEN_PROVIDER_ERROR';
}

function segmentInput(segment: any) {
  return {
    id: segment.id,
    content: segment.content,
    positionLabel: segment.position_label,
    status: segment.processing_status,
    // Missing ownership metadata must fail closed; never substitute the
    // session subject for a citation that was not proven to belong to it.
    sourceClassroomSubjectId: segment.materialVersion?.material?.lesson?.classroom_subject_id ?? '',
  };
}

function validateProviderOutput(
  suggestions: SelfPracticeWrittenSuggestion[],
  answers: Array<{ id: string; questionId: string; maxPoints: number; allowedSegmentIds: Set<string> }>
): void {
  const expected = new Map(answers.map((answer) => [answer.id, answer]));
  if (suggestions.length !== answers.length || new Set(suggestions.map((item) => item.answerId)).size !== answers.length) {
    throw Object.assign(new Error('AI returned an incomplete self-practice result'), { code: 'AI_PROVIDER_INVALID_RESPONSE' });
  }
  for (const suggestion of suggestions) {
    const answer = expected.get(suggestion.answerId);
    if (!answer || suggestion.questionId !== answer.questionId) {
      throw Object.assign(new Error('AI returned an unknown self-practice answer'), { code: 'AI_PROVIDER_INVALID_RESPONSE' });
    }
    if (!Number.isFinite(suggestion.suggestedPoints) || suggestion.suggestedPoints < 0 || suggestion.suggestedPoints > answer.maxPoints) {
      throw Object.assign(new Error('AI returned points outside the question range'), { code: 'AI_PROVIDER_INVALID_RESPONSE' });
    }
    if (!suggestion.feedback.trim() || !suggestion.evidence.trim() || suggestion.citations.length === 0) {
      throw Object.assign(new Error('AI returned an unfenced self-practice result'), { code: 'AI_PROVIDER_INVALID_RESPONSE' });
    }
    for (const citation of suggestion.citations) {
      if (!answer.allowedSegmentIds.has(citation.segmentId)) {
        throw Object.assign(new Error('AI returned an unknown self-practice citation'), { code: 'AI_PROVIDER_INVALID_RESPONSE' });
      }
    }
  }
}

export const selfPracticeWrittenGradingHandler: AutomationHandler<SelfPracticeWrittenGradingPayload> = {
  schema: selfPracticeWrittenGradingPayloadSchema,

  async run(payload, context) {
    const session = await selfPracticeWrittenGradingRepository.findForAutomation(payload.sessionId);
    if (!session || session.status === 'GRADED' || !session.submitted_at) return;

    const attemptId = await selfPracticeWrittenGradingRepository.claimAttempt(payload.sessionId, context.now, context.leaseMs);
    if (!attemptId) {
      throw new AutomationHandlerError('SELF_PRACTICE_WRITTEN_CLAIM_UNAVAILABLE', true);
    }

    try {
      const questionById = new Map(session.questions.map((question: any) => [question.id, question]));
      const providerAnswers = [] as Array<{
        answerId: string;
        questionId: string;
        prompt: string;
        answer: string;
        maxPoints: number;
        markingCriteria: string;
        segments: Array<{ id: string; content: string; positionLabel: string }>;
      }>;
      const gradingAnswers: Array<{ id: string; questionId: string; maxPoints: number; allowedSegmentIds: Set<string> }> = [];

      for (const answer of session.answers) {
        const question = questionById.get(answer.question_id) ?? answer.question;
        const sources = (question?.citations ?? []).map((citation: any) => segmentInput(citation.segment));
        const eligibility = evaluateSelfPracticeWrittenEligibility({
          markingCriteria: question?.marking_criteria ?? null,
          classroomSubjectId: session.classroom_subject_id,
          sources: sources.map((source: any) => ({
            segmentId: source.id,
            segmentStatus: source.status,
            sourceClassroomSubjectId: source.sourceClassroomSubjectId,
          })),
        });
        if (!eligibility.eligible) {
          throw Object.assign(new Error(eligibility.reason), { code: 'SELF_PRACTICE_WRITTEN_INELIGIBLE' });
        }
        const allowedSegmentIds = new Set(eligibility.segmentIds);
        gradingAnswers.push({
          id: answer.id,
          questionId: question.id,
          maxPoints: Number(question.max_points),
          allowedSegmentIds,
        });
        providerAnswers.push({
          answerId: answer.id,
          questionId: question.id,
          prompt: question.prompt,
          answer: answer.answer,
          maxPoints: Number(question.max_points),
          markingCriteria: question.marking_criteria.trim(),
          segments: sources
            .filter((source: any) => allowedSegmentIds.has(source.id))
            .map((source: any) => ({ id: source.id, content: source.content, positionLabel: source.positionLabel })),
        });
      }

      const result = await writtenGradingProvider.grade({ answers: providerAnswers });
      validateProviderOutput(result.suggestions, gradingAnswers);
      const saved = await selfPracticeWrittenGradingRepository.saveResult({
        sessionId: payload.sessionId,
        attemptId,
        completedAt: context.now,
        suggestions: result.suggestions,
      });
      if (!saved.applied) return;
    } catch (error) {
      const code = errorCode(error);
      const terminal = TERMINAL_PROVIDER_ERRORS.has(code) || code === 'SELF_PRACTICE_WRITTEN_INELIGIBLE'
        || context.attemptCount >= AUTOMATIC_ATTEMPT_BUDGET;
      await selfPracticeWrittenGradingRepository.finishFailure({
        sessionId: payload.sessionId,
        attemptId,
        completedAt: context.now,
        errorCode: code,
        terminal,
      });
      throw new AutomationHandlerError(code, !terminal);
    }
  },
};

export function registerSelfPracticeWrittenGradingAutomation(): void {
  registerAutomationHandler('SELF_PRACTICE_WRITTEN_GRADING', selfPracticeWrittenGradingHandler);
}
