import { describe, expect, it, vi } from 'vitest';
import { prisma } from '../../../../../backend/src/lib/prisma.js';
import { studentChatRepository } from '../../../../../backend/src/modules/student/student-chat.repository.js';

describe('Student chat repository summary enqueue', () => {
  it('persists the answer, advances summary version, and enqueues one matching job atomically', async () => {
    const tx = {
      aIMessage: { create: vi.fn().mockResolvedValue({ id: 'assistant-1' }) },
      aIChatTurn: { update: vi.fn().mockResolvedValue({}) },
      studentSubjectAISummary: { upsert: vi.fn().mockResolvedValue({ requested_version: 3 }) },
      automationJob: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: never) =>
      (callback as (client: typeof tx) => Promise<unknown>)(tx)
    );

    await studentChatRepository.completeTurn({
      turnId: 'turn-1',
      studentId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      classroomSubjectId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      answer: 'Câu trả lời.',
      citations: [],
    });

    expect(tx.studentSubjectAISummary.upsert).toHaveBeenCalledWith(expect.objectContaining({
      update: expect.objectContaining({ requested_version: { increment: 1 }, status: 'PENDING' }),
    }));
    expect(tx.automationJob.createMany).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        job_type: 'STUDENT_AI_SUMMARY',
        dedupe_key: expect.stringContaining(':v3'),
        payload: expect.objectContaining({ requestedVersion: 3 }),
      }),
      skipDuplicates: true,
    }));
  });
});
