import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../../../../../../backend/src/lib/prisma.js';
import { activityRepository } from '../../../../../../backend/src/modules/teacher/activities/activity.repository.js';
import * as teacherSubjectPolicy from '../../../../../../backend/src/modules/teacher/access/teacher-subject.policy.js';
import { BadRequestError } from '../../../../../../backend/src/shared/errors/app-error.js';

describe('activityRepository.deleteActivityAtomically', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('deletes linked calendar events instead of keeping orphaned events', async () => {
    const scheduleEventDeleteMany = vi.fn().mockResolvedValue({ count: 1 });
    const tx = {
      activity: {
        findUnique: vi.fn().mockResolvedValue({ id: 'activity-1', classroom_subject_id: 'subject-1' }),
        delete: vi.fn().mockResolvedValue({}),
      },
      $queryRaw: vi.fn().mockResolvedValue([]),
      exerciseSubmission: { count: vi.fn().mockResolvedValue(0) },
      scheduleEvent: {
        findMany: vi.fn().mockResolvedValue([{ id: 'event-1' }]),
        deleteMany: scheduleEventDeleteMany,
        updateMany: vi.fn(),
      },
      questionCitation: { deleteMany: vi.fn().mockResolvedValue({}) },
      question: { deleteMany: vi.fn().mockResolvedValue({}) },
      exerciseActivityLesson: { deleteMany: vi.fn().mockResolvedValue({}) },
      notification: { deleteMany: vi.fn().mockResolvedValue({}) },
      exerciseActivity: { delete: vi.fn().mockResolvedValue({}) },
    };

    vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubjectForMutation').mockResolvedValue({} as never);
    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback(tx));

    await activityRepository.deleteActivityAtomically('teacher-1', 'activity-1');

    expect(scheduleEventDeleteMany).toHaveBeenCalledWith({ where: { id: { in: ['event-1'] } } });
    expect(tx.scheduleEvent.updateMany).not.toHaveBeenCalled();
  });

  it('does not publish a closed activity through the draft publish endpoint', async () => {
    const tx = {
      activity: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'activity-1', classroom_subject_id: 'subject-1', status: 'CLOSED', closes_at: new Date('2027-12-31T00:00:00Z'),
          exercise: { exercise_type: 'QUIZ', lessons: [], _count: { questions: 1 } },
        }),
      },
      $queryRaw: vi.fn().mockResolvedValue([]),
    };
    vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubjectForMutation').mockResolvedValue({} as never);
    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback(tx));

    await expect(activityRepository.publishActivityAtomically('teacher-1', 'activity-1'))
      .rejects.toThrow(BadRequestError);
    expect(tx.$queryRaw).toHaveBeenCalledOnce();
  });
});

it('validates edited question citations against published sources inside the transaction', async () => {
  const tx = {
    $queryRaw: vi.fn(),
    activity: { findUnique: vi.fn().mockResolvedValue({ id: 'a', status: 'DRAFT', classroom_subject_id: 'cs', exercise: { exercise_type: 'QUIZ', lessons: [{ lesson_id: 'lesson' }] } }) },
    exerciseSubmission: { count: vi.fn().mockResolvedValue(0) },
    learningMaterial: { findMany: vi.fn().mockResolvedValue([]) },
    materialSegment: { findMany: vi.fn().mockResolvedValue([]) },
    question: { deleteMany: vi.fn() },
  };
  vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubjectForMutation').mockResolvedValue({} as never);
  vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback(tx));
  await expect(activityRepository.putQuestionsAtomically('teacher', 'a', [{ prompt: 'Q', options: ['A', 'B', 'C', 'D'], answerKey: 'A', explanation: 'Why', maxPoints: 1, lessonId: 'lesson', citations: [{ segmentId: 'unpublished', excerpt: 'Evidence' }] }])).rejects.toThrow('citation không thuộc nguồn hợp lệ');
  expect(tx.learningMaterial.findMany).toHaveBeenCalledOnce();
  expect(tx.materialSegment.findMany).not.toHaveBeenCalled();
  expect(tx.question.deleteMany).not.toHaveBeenCalled();
});
