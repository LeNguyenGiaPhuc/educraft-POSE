import { prisma } from '../../lib/prisma.js';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { BadRequestError, NotFoundError } from '../../shared/errors/app-error.js';

const notificationCursorSchema = z.object({ createdAt: z.string().datetime(), id: z.string().uuid() });

function readNotificationCursor(value: string) {
  try {
    return notificationCursorSchema.parse(JSON.parse(Buffer.from(value, 'base64url').toString('utf8')));
  } catch {
    throw new BadRequestError('Cursor thông báo không hợp lệ');
  }
}

export const studentCalendarService = {
  async getCalendar(studentId: string) {
    const memberships = await prisma.classroomEnrollment.findMany({
      where: { student_id: studentId }, select: { classroom_id: true },
    });
    const classroomIds = memberships.map((item) => item.classroom_id);
    const events = await prisma.scheduleEvent.findMany({
      where: {
        classroomSubject: { classroom_id: { in: classroomIds } },
        published_at: { not: null },
      },
      orderBy: { starts_at: 'asc' },
      select: {
        id: true,
        classroom_subject_id: true,
        title: true,
        details: true,
        event_type: true,
        starts_at: true,
        published_at: true,
        lesson_id: true,
        activity_id: true,
        classroomSubject: { include: { classroom: true, subject: true } },
        lesson: { select: { id: true, title: true } },
        activity: { select: { id: true, title: true, kind: true } },
        notifications: { where: { recipient_id: studentId }, select: { id: true, read_at: true } },
      },
    });
    const notifications = await prisma.notification.findMany({
      where: { recipient_id: studentId, OR: [
        { scheduleEvent: { classroomSubject: { classroom_id: { in: classroomIds } } } },
        { activity: { classroomSubject: { classroom_id: { in: classroomIds } } } },
      ] },
      orderBy: { created_at: 'desc' },
      include: {
        scheduleEvent: { select: {
          id: true,
          classroom_subject_id: true,
          lesson_id: true,
          activity_id: true,
          title: true,
          details: true,
          event_type: true,
          starts_at: true,
          published_at: true,
          classroomSubject: { include: { classroom: true, subject: true } },
          lesson: true,
          activity: true,
        } },
        activity: { include: { classroomSubject: { include: { classroom: true, subject: true } } } },
      },
    });
    return { events, notifications };
  },

  async listNotifications(studentId: string, input: { limit: number; before?: string } = { limit: 20 }) {
    const cursor = input.before ? readNotificationCursor(input.before) : null;
    const where: Prisma.NotificationWhereInput = { recipient_id: studentId };
    if (cursor) {
      const createdAt = new Date(cursor.createdAt);
      where.OR = [
        { created_at: { lt: createdAt } },
        { created_at: createdAt, id: { lt: cursor.id } },
      ];
    }
    const [items, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
        take: input.limit + 1,
        select: {
          id: true, title: true, body: true, created_at: true, read_at: true,
          scheduleEvent: { select: { id: true, lesson_id: true, activity_id: true, classroom_subject_id: true } },
          activity: { select: { id: true, classroom_subject_id: true } },
        },
      }),
      prisma.notification.count({ where: { recipient_id: studentId, read_at: null } }),
    ]);
    const page = items.slice(0, input.limit);
    const last = page.at(-1);
    const hasMore = items.length > input.limit;
    return {
      items: page.map((item) => {
        const event = item.scheduleEvent;
        const activity = item.activity;
        const relatedPath = event?.lesson_id
          ? `/student/lessons/${event.lesson_id}`
          : event?.activity_id
            ? `/student/activities?subject=${event.classroom_subject_id}`
            : activity
              ? `/student/activities?subject=${activity.classroom_subject_id}`
              : event
                ? `/student/calendar?event=${event.id}`
                : null;
        return {
          id: item.id, title: item.title, body: item.body,
          createdAt: item.created_at.toISOString(),
          readAt: item.read_at?.toISOString() ?? null,
          relatedPath,
        };
      }),
      unreadCount,
      hasMore,
      nextCursor: hasMore && last ? Buffer.from(JSON.stringify({ createdAt: last.created_at.toISOString(), id: last.id }), 'utf8').toString('base64url') : null,
    };
  },

  async markNotificationRead(studentId: string, notificationId: string, read: boolean) {
    const result = await prisma.notification.updateMany({
      where: { id: notificationId, recipient_id: studentId },
      data: { read_at: read ? new Date() : null },
    });
    if (!result.count) throw new NotFoundError('Không tìm thấy thông báo');
    return { id: notificationId, read };
  },
};
