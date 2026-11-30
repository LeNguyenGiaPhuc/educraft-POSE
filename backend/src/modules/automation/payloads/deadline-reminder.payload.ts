import { z } from 'zod';

export const deadlineReminderPayloadSchema = z.object({
  schemaVersion: z.literal(1),
  resourceKind: z.enum(['EXERCISE', 'NOTEBOOK_PERIOD']),
  resourceId: z.string().min(1),
  expectedDeadline: z.string().datetime({ offset: true }),
  deadlineVersion: z.number().int().positive(),
});

export type DeadlineReminderPayload = z.infer<typeof deadlineReminderPayloadSchema>;
