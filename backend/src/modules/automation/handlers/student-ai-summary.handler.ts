import { AutomationHandlerError, type AutomationHandler } from '../automation-handler.js';
import { registerAutomationHandler } from '../automation-registry.js';
import {
  studentAiSummaryPayloadSchema,
  type StudentAiSummaryPayload,
} from '../payloads/student-ai-summary.payload.js';
import { studentSummaryProvider } from '../../teacher/ai-summary/student-summary.provider.js';
import { studentSummaryRepository } from '../../teacher/ai-summary/student-summary.repository.js';

const AUTOMATIC_ATTEMPT_BUDGET = 3;
const GREETING = /^(xin chào|chào|hello|hi|cảm ơn|thanks)[!.\s]*$/iu;

function normalizedTopicKey(label: string): string {
  return label.trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');
}

export const studentAiSummaryHandler: AutomationHandler<StudentAiSummaryPayload> = {
  schema: studentAiSummaryPayloadSchema,

  async run(payload, context) {
    const claimed = await studentSummaryRepository.claim(
      payload.studentId,
      payload.classroomSubjectId,
      payload.requestedVersion
    );
    if (!claimed) return;
    if (claimed.busy) {
      throw new AutomationHandlerError('STUDENT_AI_SUMMARY_BUSY', true);
    }

    try {
      const allPrompts = await studentSummaryRepository.findPrompts(
        payload.studentId,
        payload.classroomSubjectId
      );
      const prompts = allPrompts.filter((prompt) => !GREETING.test(prompt.content.trim()));
      if (prompts.length === 0) {
        await studentSummaryRepository.saveResult({
          id: claimed.id,
          requestedVersion: claimed.requestedVersion,
          summary: 'Chưa có câu hỏi học tập để tổng hợp.',
          topics: [], learningSignals: [], promptCount: 0, lastMessage: null,
          generatedAt: context.now,
        });
        return;
      }

      const output = await studentSummaryProvider.summarize({
        subjectName: claimed.subjectName,
        previousSummary: claimed.summary,
        existingTopicLabels: claimed.topics.map((topic) => topic.label),
        prompts: prompts.map(({ messageId, content }) => ({ messageId, content })),
      });
      const allowedIds = new Set(prompts.map((prompt) => prompt.messageId));
      const topics = new Map<string, { label: string; sourceIds: Set<string> }>();
      for (const topic of output.topics) {
        const key = normalizedTopicKey(topic.label);
        if (!key) continue;
        const current = topics.get(key) ?? { label: topic.label.trim(), sourceIds: new Set<string>() };
        for (const id of topic.sourceMessageIds) {
          if (!allowedIds.has(id)) {
            throw Object.assign(new Error('Unknown summary source message'), {
              code: 'AI_PROVIDER_INVALID_RESPONSE',
            });
          }
          current.sourceIds.add(id);
        }
        topics.set(key, current);
      }
      const lastPrompt = prompts.at(-1) ?? null;
      await studentSummaryRepository.saveResult({
        id: claimed.id,
        requestedVersion: claimed.requestedVersion,
        summary: output.summary,
        topics: [...topics.values()].map((topic) => ({
          label: topic.label, count: topic.sourceIds.size,
        })),
        learningSignals: output.learningSignals,
        promptCount: prompts.length,
        lastMessage: lastPrompt
          ? { id: lastPrompt.messageId, createdAt: lastPrompt.createdAt }
          : null,
        generatedAt: context.now,
      });
    } catch (error) {
      const code = error instanceof Error && 'code' in error && typeof error.code === 'string'
        ? error.code
        : 'STUDENT_AI_SUMMARY_PROVIDER_ERROR';
      const permanent = code === 'AI_PROVIDER_UNAVAILABLE';
      const terminal = permanent || context.attemptCount >= AUTOMATIC_ATTEMPT_BUDGET;
      await studentSummaryRepository.fail(claimed.id, claimed.requestedVersion, code, terminal);
      throw new AutomationHandlerError(code, !terminal);
    }
  },
};

export function registerStudentAiSummaryAutomation(): void {
  registerAutomationHandler('STUDENT_AI_SUMMARY', studentAiSummaryHandler);
}
