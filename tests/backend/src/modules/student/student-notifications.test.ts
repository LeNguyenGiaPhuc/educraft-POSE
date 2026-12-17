import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../../../../../backend/src/lib/prisma.js';
import { studentCalendarService } from '../../../../../backend/src/modules/student/student-calendar.service.js';

describe('student notification history', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('returns 20 records and a cursor when older notifications exist', async () => {
    const createdAt = new Date('2026-11-29T12:00:00.000Z');
    const records = Array.from({ length: 21 }, (_, index) => ({
      id: `00000000-0000-4000-8000-${String(21 - index).padStart(12, '0')}`,
      title: 'Thông báo', body: 'Nội dung', created_at: createdAt, read_at: null,
      scheduleEvent: null, activity: null,
    }));
    const query = vi.spyOn(prisma.notification, 'findMany').mockResolvedValue(records as never);
    vi.spyOn(prisma.notification, 'count').mockResolvedValue(21);
    const first = await studentCalendarService.listNotifications('student-1', { limit: 20 });
    expect(first.items).toHaveLength(20);
    expect(first.hasMore).toBe(true);
    expect(first.nextCursor).toEqual(expect.any(String));
    expect(first.unreadCount).toBe(21);
    expect(query.mock.calls[0][0]).toMatchObject({ where: { recipient_id: 'student-1' }, take: 21 });

    query.mockResolvedValue([]);
    const next = await studentCalendarService.listNotifications('student-1', { limit: 20, before: first.nextCursor! });
    expect(next.hasMore).toBe(false);
    expect(query.mock.calls[1][0]?.where).toMatchObject({ recipient_id: 'student-1', OR: [
      { created_at: { lt: createdAt } },
      { created_at: createdAt, id: { lt: records[19].id } },
    ] });
  });

  it('rejects a malformed cursor before querying notifications', async () => {
    const query = vi.spyOn(prisma.notification, 'findMany');
    await expect(studentCalendarService.listNotifications('student-1', { limit: 20, before: 'broken' })).rejects.toMatchObject({ statusCode: 400 });
    expect(query).not.toHaveBeenCalled();
  });
});
