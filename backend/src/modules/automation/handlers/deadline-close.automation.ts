import { enqueueDeadlineCloseJob } from '../deadline-jobs.js';
import { registerReconciliationStep } from '../automation-reconciliation.js';
import { registerAutomationHandler } from '../automation-registry.js';
import { activityAutoCloseHandler } from './activity-auto-close.handler.js';
import { notebookPeriodAutoCloseHandler } from './notebook-period-auto-close.handler.js';

export function registerDeadlineCloseAutomation(): void {
  registerAutomationHandler('ACTIVITY_AUTO_CLOSE', activityAutoCloseHandler);
  registerAutomationHandler('NOTEBOOK_PERIOD_AUTO_CLOSE', notebookPeriodAutoCloseHandler);

  registerReconciliationStep('overdue-activity-close-v1', async ({ cursor, batchSize, tx }) => {
    const activities = await tx.activity.findMany({
      where: {
        kind: 'EXERCISE',
        status: 'PUBLISHED',
        closes_at: { lte: new Date() },
        ...(cursor ? { id: { gt: cursor } } : {}),
      },
      orderBy: { id: 'asc' },
      take: batchSize,
      select: { id: true, closes_at: true, deadline_version: true },
    });
    for (const activity of activities) {
      if (!activity.closes_at || activity.deadline_version < 1) continue;
      await enqueueDeadlineCloseJob(tx, {
        kind: 'ACTIVITY',
        resourceId: activity.id,
        deadline: activity.closes_at,
        deadlineVersion: activity.deadline_version,
      });
    }
    return {
      nextCursor: activities.length === batchSize ? activities.at(-1)?.id ?? null : null,
      processed: activities.length,
    };
  });

  registerReconciliationStep('overdue-notebook-period-close-v1', async ({ cursor, batchSize, tx }) => {
    const periods = await tx.notebookCheckPeriod.findMany({
      where: {
        closed_at: null,
        due_at: { lte: new Date() },
        ...(cursor ? { id: { gt: cursor } } : {}),
      },
      orderBy: { id: 'asc' },
      take: batchSize,
      select: { id: true, due_at: true, deadline_version: true },
    });
    for (const period of periods) {
      await enqueueDeadlineCloseJob(tx, {
        kind: 'NOTEBOOK_PERIOD',
        resourceId: period.id,
        deadline: period.due_at,
        deadlineVersion: period.deadline_version,
      });
    }
    return {
      nextCursor: periods.length === batchSize ? periods.at(-1)?.id ?? null : null,
      processed: periods.length,
    };
  });

  registerReconciliationStep('published-notebook-period-visibility-v1', async ({
    cursor,
    batchSize,
    tx,
  }) => {
    const periods = await tx.notebookCheckPeriod.findMany({
      where: {
        activity: { activity: { status: 'PUBLISHED' } },
        ...(cursor ? { id: { gt: cursor } } : {}),
      },
      orderBy: { id: 'asc' },
      take: batchSize,
      include: {
        activity: {
          include: {
            activity: {
              include: {
                classroomSubject: { include: { subject: true } },
              },
            },
          },
        },
      },
    });

    for (const period of periods) {
      const activity = period.activity.activity;
      let scheduleEvent = await tx.scheduleEvent.findFirst({
        where: { activity_id: activity.id, starts_at: period.due_at },
        select: { id: true },
      });
      scheduleEvent ??= await tx.scheduleEvent.create({
        data: {
          classroom_subject_id: activity.classroom_subject_id,
          created_by_id: activity.created_by_id,
          activity_id: activity.id,
          title: activity.title,
          details: activity.description,
          event_type: 'NOTEBOOK_CHECK',
          starts_at: period.due_at,
          published_at: activity.published_at ?? new Date(),
        },
        select: { id: true },
      });

      const enrollments = await tx.classroomEnrollment.findMany({
        where: {
          classroom_id: activity.classroomSubject.classroom_id,
          left_at: null,
        },
        select: { student_id: true },
      });
      if (enrollments.length > 0) {
        await tx.notification.createMany({
          data: enrollments.map((enrollment) => ({
            recipient_id: enrollment.student_id,
            schedule_event_id: scheduleEvent.id,
            dedupe_key: `notebook-period:${period.id}`,
            title: `Kiểm tra vở mới: ${activity.title}`,
            body: `Giáo viên đã công bố hoạt động kiểm tra vở "${activity.title}" môn ${activity.classroomSubject.subject.name}. Vui lòng hoàn thành trước hạn nộp.`,
          })),
          skipDuplicates: true,
        });
      }
    }

    return {
      nextCursor: periods.length === batchSize ? periods.at(-1)?.id ?? null : null,
      processed: periods.length,
    };
  });
}
