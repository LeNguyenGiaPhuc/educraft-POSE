import { z } from 'zod';

export const writtenGradingPayloadSchema = z.object({
  schemaVersion: z.literal(1),
  submissionId: z.string().uuid(),
  gradingVersion: z.number().int().positive(),
});

export type WrittenGradingPayload = z.infer<typeof writtenGradingPayloadSchema>;
