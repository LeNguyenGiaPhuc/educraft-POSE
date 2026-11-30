import { z } from 'zod';

export const deadlinePayloadSchema = z.object({
  schemaVersion: z.literal(1),
  resourceId: z.string().min(1),
  expectedDeadline: z.string().datetime({ offset: true }),
  deadlineVersion: z.number().int().positive(),
});

export type DeadlinePayload = z.infer<typeof deadlinePayloadSchema>;

export const deadlineReminderPayloadSchema = z.object({
  schemaVersion: z.literal(1),
  resourceKind: z.enum(['EXERCISE', 'NOTEBOOK_PERIOD']),
  resourceId: z.string().min(1),
  expectedDeadline: z.string().datetime({ offset: true }),
  deadlineVersion: z.number().int().positive(),
});

export type DeadlineReminderPayload = z.infer<typeof deadlineReminderPayloadSchema>;

export const materialProcessingPayloadSchema = z.object({
  schemaVersion: z.literal(1),
  materialId: z.string().uuid(),
  versionId: z.string().uuid(),
});

export type MaterialProcessingPayload = z.infer<typeof materialProcessingPayloadSchema>;

export const notebookAnalysisPayloadSchema = z.object({
  schemaVersion: z.literal(1),
  submissionId: z.string().uuid(),
  analysisVersion: z.number().int().nonnegative(),
});

export type NotebookAnalysisPayload = z.infer<typeof notebookAnalysisPayloadSchema>;

export const writtenGradingPayloadSchema = z.object({
  schemaVersion: z.literal(1),
  submissionId: z.string().uuid(),
  gradingVersion: z.number().int().positive(),
});

export type WrittenGradingPayload = z.infer<typeof writtenGradingPayloadSchema>;

export const selfPracticeWrittenGradingPayloadSchema = z.object({
  schemaVersion: z.literal(1),
  sessionId: z.string().uuid(),
}).strict();

export type SelfPracticeWrittenGradingPayload = z.infer<typeof selfPracticeWrittenGradingPayloadSchema>;

export const studentAiSummaryPayloadSchema = z.object({
  schemaVersion: z.literal(1),
  studentId: z.string().uuid(),
  classroomSubjectId: z.string().uuid(),
  requestedVersion: z.number().int().positive(),
});

export type StudentAiSummaryPayload = z.infer<typeof studentAiSummaryPayloadSchema>;
