import { z } from 'zod';

export const studentAiSummaryPayloadSchema = z.object({
  schemaVersion: z.literal(1),
  studentId: z.string().uuid(),
  classroomSubjectId: z.string().uuid(),
  requestedVersion: z.number().int().positive(),
});

export type StudentAiSummaryPayload = z.infer<typeof studentAiSummaryPayloadSchema>;
