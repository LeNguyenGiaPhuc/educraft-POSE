import { z } from 'zod';

const cursorValueSchema = z.object({
  createdAt: z.string().datetime(),
  id: z.string().uuid(),
});

export type StudentChatCursor = z.infer<typeof cursorValueSchema>;

export function encodeStudentChatCursor(cursor: StudentChatCursor): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

export function decodeStudentChatCursor(value: string): StudentChatCursor {
  const decoded = Buffer.from(value, 'base64url').toString('utf8');
  return cursorValueSchema.parse(JSON.parse(decoded));
}

export const studentChatQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  before: z.string().trim().min(1).optional(),
}).transform((input, context) => {
  try {
    return {
      limit: input.limit,
      before: input.before ? decodeStudentChatCursor(input.before) : undefined,
    };
  } catch {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['before'],
      message: 'Cursor hội thoại không hợp lệ',
    });
    return z.NEVER;
  }
});

export const studentChatTurnSchema = z.object({
  question: z.string().trim().min(1).max(2_000),
  classroomSubjectId: z.string().uuid(),
});
