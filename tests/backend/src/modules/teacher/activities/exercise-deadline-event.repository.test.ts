import { describe, expect, it, vi } from 'vitest';
import {
  createExerciseDeadlineEventIfMissing,
  exerciseDeadlineSourceKey,
  upsertExerciseDeadlineEvent,
} from '../../../../../../backend/src/modules/teacher/activities/exercise-deadline-event.repository.js';

describe('exercise deadline calendar event repository', () => {
  it('uses a stable source key and upserts the system event', async () => {
    const upsert = vi.fn().mockResolvedValue({ id: 'event-1', starts_at: new Date('2026-12-01T09:00:00Z') });
    const tx = { scheduleEvent: { upsert } } as never;
    const input = {
      activityId: 'activity-1', classroomSubjectId: 'subject-1', createdById: 'teacher-1',
      exerciseType: 'QUIZ' as const, title: 'Quiz 1', description: 'Làm bài',
      deadline: new Date('2026-12-01T09:00:00Z'), publishedAt: new Date('2026-11-30T09:00:00Z'),
    };
    await expect(upsertExerciseDeadlineEvent(tx, input)).resolves.toEqual(expect.objectContaining({ id: 'event-1' }));
    expect(exerciseDeadlineSourceKey(input.activityId)).toBe('exercise-deadline:activity-1');
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { source_key: 'exercise-deadline:activity-1' },
      create: expect.objectContaining({ activity_id: 'activity-1', event_type: 'QUIZ', starts_at: input.deadline, published_at: input.publishedAt }),
      update: expect.objectContaining({ starts_at: input.deadline, title: 'Quiz 1' }),
    }));
  });

  it('creates a missing system event without updating an existing one', async () => {
    const create = vi.fn().mockResolvedValue({ id: 'event-1', starts_at: new Date('2026-12-01T09:00:00Z') });
    const tx = { scheduleEvent: { create, findUnique: vi.fn() } } as never;
    const input = {
      activityId: 'activity-1', classroomSubjectId: 'subject-1', createdById: 'teacher-1',
      exerciseType: 'QUIZ' as const, title: 'Quiz 1', description: '',
      deadline: new Date('2026-12-01T09:00:00Z'), publishedAt: new Date('2026-11-30T09:00:00Z'),
    };

    await expect(createExerciseDeadlineEventIfMissing(tx, input)).resolves.toEqual({
      created: true, id: 'event-1', starts_at: input.deadline,
    });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ details: 'Hạn nộp hoạt động', source_key: 'exercise-deadline:activity-1' }),
    }));
  });
});
