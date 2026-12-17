import { z } from 'zod';

export const writtenSubmissionParamSchema = z.object({ submissionId: z.string().uuid() });

export const finalizeWrittenSubmissionSchema = z.object({
  answers: z.array(z.object({
    answerId: z.string().uuid(),
    earnedPoints: z.number().finite().nonnegative(),
    feedback: z.string().trim().max(2_000).default(''),
  })).min(1),
  teacherComment: z.string().trim().max(2_000).optional(),
});

export type FinalizeWrittenSubmissionInput = z.infer<typeof finalizeWrittenSubmissionSchema>;
