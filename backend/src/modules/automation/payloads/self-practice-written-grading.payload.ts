import { z } from 'zod';

export const selfPracticeWrittenGradingPayloadSchema = z.object({
  schemaVersion: z.literal(1),
  sessionId: z.string().uuid(),
}).strict();

export type SelfPracticeWrittenGradingPayload = z.infer<typeof selfPracticeWrittenGradingPayloadSchema>;
