import { z } from 'zod';

export const deadlinePayloadSchema = z.object({
  schemaVersion: z.literal(1),
  resourceId: z.string().min(1),
  expectedDeadline: z.string().datetime({ offset: true }),
  deadlineVersion: z.number().int().positive(),
});

export type DeadlinePayload = z.infer<typeof deadlinePayloadSchema>;
