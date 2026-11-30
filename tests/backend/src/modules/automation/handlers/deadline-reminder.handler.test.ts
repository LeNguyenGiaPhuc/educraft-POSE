import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../../../../../../backend/src/lib/prisma.js';
import { deadlineReminderHandler } from '../../../../../../backend/src/modules/automation/handlers/deadline-reminder.handler.js';
import { activityRepository } from '../../../../../../backend/src/modules/teacher/activities/activity.repository.js';
import { activityReadRepository } from '../../../../../../backend/src/modules/teacher/activities/activity-read.repository.js';

const now = new Date('2026-11-29T12:00:00.000Z');
const payload = {
  schemaVersion: 1 as const,
  resourceKind: 'EXERCISE' as const,
  resourceId: 'activity-1',
  expectedDeadline: '2026-11-30T11:00:00.000Z',
  deadlineVersion: 2,
};

describe('deadlineReminderHandler', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('notifies only active enrolled students who have not submitted', async () => {
    vi.spyOn(activityReadRepository, 'findReminderContext').mockResolvedValue({
      title: 'Bài tập khí hậu',
      classroomId: 'class-1',
      classroomStatus: 'ACTIVE',
      isOpen: true,
      deadline: new Date(payload.expectedDeadline),
      deadlineVersion: 2,
      submittedStudentIds: ['student-2'],
    });
    vi.spyOn(prisma.classroomEnrollment, 'findMany').mockResolvedValue([
      { student_id: 'student-1' },
      { student_id: 'student-2' },
    ]);
    const createMany = vi.spyOn(prisma.notification, 'createMany').mockResolvedValue({ count: 1 });

    await deadlineReminderHandler.run(payload, { jobId: 'job-1', attemptCount: 1, now });

    expect(createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({
        recipient_id: 'student-1',
        dedupe_key: 'deadline-reminder:EXERCISE:activity-1:2:student-1',
      })],
      skipDuplicates: true,
    });
  });

  it.each([
    [{ classroomStatus: 'ARCHIVED', isOpen: true, deadlineVersion: 2 }],
    [{ classroomStatus: 'ACTIVE', isOpen: false, deadlineVersion: 2 }],
    [{ classroomStatus: 'ACTIVE', isOpen: true, deadlineVersion: 1 }],
  ])('does not notify when current resource state invalidates the reminder', async (state) => {
    vi.spyOn(activityReadRepository, 'findReminderContext').mockResolvedValue({
      title: 'Bài tập',
      classroomId: 'class-1',
      deadline: new Date(payload.expectedDeadline),
      submittedStudentIds: [],
      ...state,
    } as never);
    const enrollmentQuery = vi.spyOn(prisma.classroomEnrollment, 'findMany');

    await deadlineReminderHandler.run(payload, { jobId: 'job-1', attemptCount: 1, now });

    expect(enrollmentQuery).not.toHaveBeenCalled();
  });

  it('succeeds without creating notifications when everyone submitted', async () => {
    vi.spyOn(activityReadRepository, 'findReminderContext').mockResolvedValue({
      title: 'Bài tập',
      classroomId: 'class-1',
      classroomStatus: 'ACTIVE',
      isOpen: true,
      deadline: new Date(payload.expectedDeadline),
      deadlineVersion: 2,
      submittedStudentIds: ['student-1'],
    });
    vi.spyOn(prisma.classroomEnrollment, 'findMany').mockResolvedValue([{ student_id: 'student-1' }]);
    const createMany = vi.spyOn(prisma.notification, 'createMany');

    await deadlineReminderHandler.run(payload, { jobId: 'job-1', attemptCount: 1, now });

    expect(createMany).not.toHaveBeenCalled();
  });
});
