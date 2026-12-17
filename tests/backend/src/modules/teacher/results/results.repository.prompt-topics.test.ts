import { afterEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../../../../../../backend/src/lib/prisma.js';
import { resultsAnalyticsRepository } from '../../../../../../backend/src/modules/teacher/results/results-analytics.repository.js';

describe('Teacher prompt topic repository', () => {
  afterEach(() => vi.restoreAllMocks());

  it('derives current topics from attributed student chat questions when no monthly summary exists', async () => {
    vi.spyOn(prisma.subjectPromptTopic, 'findMany').mockResolvedValue([]);
    vi.spyOn(prisma.aIMessage, 'findMany').mockResolvedValue([
      {
        id: 'message-1',
        content: 'Nhà Lý dời đô về đâu?',
        created_at: new Date('2026-11-29T08:00:00.000Z'),
        turn: { conversation: { student: { id: 'student-1', username: 'student', full_name: 'Học sinh Một' } } },
      },
      {
        id: 'message-2',
        content: 'Nhà Lý dời đô về đâu?',
        created_at: new Date('2026-11-29T09:00:00.000Z'),
        turn: { conversation: { student: { id: 'student-1', username: 'student', full_name: 'Học sinh Một' } } },
      },
      {
        id: 'message-3',
        content: 'Nhà Trần được thành lập thế nào?',
        created_at: new Date('2026-11-30T09:00:00.000Z'),
        turn: { conversation: { student: { id: 'student-1', username: 'student', full_name: 'Học sinh Một' } } },
      },
      {
        id: 'message-4',
        content: 'Xin chào bạn',
        created_at: new Date('2026-11-30T10:00:00.000Z'),
        turn: { conversation: { student: { id: 'student-1', username: 'student', full_name: 'Học sinh Một' } } },
      },
    ] as never);

    const result = await resultsAnalyticsRepository.findPromptTopics('subject-1', { studentId: 'student-1' });

    expect(prisma.aIMessage.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        role: 'USER',
        attributed_classroom_subject_id: 'subject-1',
        turn: { conversation: { student_id: 'student-1' } },
      }),
    }));
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      student_id: 'student-1',
      period_start: new Date('2026-11-01T00:00:00.000Z'),
      period_end: new Date('2026-11-30T00:00:00.000Z'),
      prompt_count: 3,
      topics: [
        { label: 'Nhà Lý dời đô về đâu?', count: 2 },
        { label: 'Nhà Trần được thành lập thế nào?', count: 1 },
      ],
    });
  });

  it('does not duplicate live questions for a reporting period that already has a generated summary', async () => {
    vi.spyOn(prisma.subjectPromptTopic, 'findMany').mockResolvedValue([{
      id: 'summary-1',
      student_id: 'student-1',
      period_start: new Date('2026-11-01T00:00:00.000Z'),
      period_end: new Date('2026-11-30T00:00:00.000Z'),
      topics: [{ label: 'Nhà Lý', count: 2 }],
      prompt_count: 2,
      generated_at: new Date('2026-11-30T10:00:00.000Z'),
      student: { id: 'student-1', username: 'student', full_name: 'Học sinh Một' },
    }] as never);
    vi.spyOn(prisma.aIMessage, 'findMany').mockResolvedValue([{
      id: 'message-1',
      content: 'Nhà Lý dời đô về đâu?',
      created_at: new Date('2026-11-29T08:00:00.000Z'),
      turn: { conversation: { student: { id: 'student-1', username: 'student', full_name: 'Học sinh Một' } } },
    }] as never);

    const result = await resultsAnalyticsRepository.findPromptTopics('subject-1', { studentId: 'student-1' });

    expect(result).toHaveLength(1);
    expect(result[0]?.id).toBe('summary-1');
  });
});
