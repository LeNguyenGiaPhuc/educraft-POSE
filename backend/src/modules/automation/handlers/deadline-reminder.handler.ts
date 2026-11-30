import { prisma } from '../../../lib/prisma.js';
import { activityReadRepository } from '../../teacher/activities/activity-read.repository.js';
import { notebookCheckRepository } from '../../teacher/notebook-checks/notebook-check.repository.js';
import type { AutomationHandler } from '../automation-handler.js';
import {
  deadlineReminderPayloadSchema,
  type DeadlineReminderPayload,
} from '../automation-job.payloads.js';

export const deadlineReminderHandler: AutomationHandler<DeadlineReminderPayload> = {
  schema: deadlineReminderPayloadSchema,
  async run(payload, context) {
    const expectedDeadline = new Date(payload.expectedDeadline);
    if (expectedDeadline.getTime() <= context.now.getTime()) return;

    const resource = payload.resourceKind === 'EXERCISE'
      ? await activityReadRepository.findReminderContext(payload.resourceId)
      : await notebookCheckRepository.findPeriodReminderContext(payload.resourceId);
    if (!resource) return;
    if (resource.classroomStatus !== 'ACTIVE' || !resource.isOpen) return;
    if (resource.deadlineVersion !== payload.deadlineVersion) return;
    if (resource.deadline.getTime() !== expectedDeadline.getTime()) return;

    const enrollments = await prisma.classroomEnrollment.findMany({
      where: {
        classroom_id: resource.classroomId,
        left_at: null,
        student: { status: 'ACTIVE' },
      },
      select: { student_id: true },
    });
    const submitted = new Set(resource.submittedStudentIds);
    const recipients = enrollments.filter(({ student_id }) => !submitted.has(student_id));
    if (recipients.length === 0) return;

    await prisma.notification.createMany({
      data: recipients.map(({ student_id }) => ({
        recipient_id: student_id,
        dedupe_key: `deadline-reminder:${payload.resourceKind}:${payload.resourceId}:${payload.deadlineVersion}:${student_id}`,
        title: `Sắp đến hạn: ${resource.title}`,
        body: `Hạn nộp còn chưa đầy 24 giờ. Em hãy hoàn thành trước ${expectedDeadline.toLocaleString('vi-VN')}.`,
      })),
      skipDuplicates: true,
    });
  },
};
