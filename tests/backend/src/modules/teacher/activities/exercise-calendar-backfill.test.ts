import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../../../../../../backend/src/lib/prisma.js';
import { backfillExerciseCalendarEvents } from '../../../../../../backend/src/modules/teacher/activities/exercise-calendar-backfill.js';

const row = (id: string) => ({
  id, classroom_subject_id: 'subject-1', created_by_id: 'teacher-1', title: 'Quiz', description: 'Mô tả',
  published_at: new Date('2026-11-30T10:00:00Z'), closes_at: new Date('2026-12-01T10:00:00Z'), exercise: { exercise_type: 'QUIZ' as const },
});

describe('exercise calendar backfill', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('creates only missing system events and is dry-run safe', async () => {
    vi.spyOn(prisma.activity, 'findMany').mockResolvedValueOnce([row('a1'), row('a2')] as never).mockResolvedValueOnce([] as never);
    vi.spyOn(prisma.scheduleEvent, 'findUnique').mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'existing' } as never);
    const transaction = vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback({ scheduleEvent: { upsert: vi.fn() } }));
    await expect(backfillExerciseCalendarEvents({ dryRun: true, batchSize: 2 })).resolves.toEqual({ scanned: 2, created: 1, skipped: 1, failed: [] });
    expect(transaction).not.toHaveBeenCalled();
  });

  it('reports one failed row and continues with later rows', async () => {
    vi.spyOn(prisma.activity, 'findMany').mockResolvedValueOnce([row('a1'), row('a2')] as never).mockResolvedValueOnce([] as never);
    vi.spyOn(prisma.scheduleEvent, 'findUnique').mockResolvedValue(null);
    let call = 0;
    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => {
      call += 1;
      if (call === 1) throw new Error('write failed');
      return callback({ scheduleEvent: { create: vi.fn().mockResolvedValue({ id: 'event-2', starts_at: row('a2').closes_at }) } });
    });
    await expect(backfillExerciseCalendarEvents({ dryRun: false, batchSize: 2 })).resolves.toMatchObject({ scanned: 2, created: 1, failed: [{ activityId: 'a1', message: 'write failed' }] });
  });
});
