import { z } from 'zod';

export const materialProcessingPayloadSchema = z.object({
  schemaVersion: z.literal(1),
  materialId: z.string().uuid(),
  versionId: z.string().uuid(),
});

export type MaterialProcessingPayload = z.infer<typeof materialProcessingPayloadSchema>;
