import { z } from 'zod';

export const notebookAnalysisPayloadSchema = z.object({
  schemaVersion: z.literal(1),
  submissionId: z.string().uuid(),
  analysisVersion: z.number().int().nonnegative(),
});

export type NotebookAnalysisPayload = z.infer<typeof notebookAnalysisPayloadSchema>;
