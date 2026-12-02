import { describe, expect, it, vi } from 'vitest'
import { studentApi, type StudentNotifications } from '../../../../../../frontend/src/lib/api/student'
import { mergeNotificationPages } from '../../../../../../frontend/src/features/student/notifications/notification-pages'

const first: StudentNotifications = {
  items: [{ id: 'new', title: 'Mới', body: '', createdAt: '2026-11-30T00:00:00Z', readAt: null, relatedPath: null }],
  unreadCount: 2, hasMore: true, nextCursor: 'cursor-1',
}
const older: StudentNotifications = {
  items: [{ id: 'old', title: 'Cũ', body: '', createdAt: '2026-11-29T00:00:00Z', readAt: null, relatedPath: null }],
  unreadCount: 2, hasMore: false, nextCursor: null,
}

describe('notification bell history', () => {
  it('requests the next page through the existing student API', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: older }), { status: 200, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(studentApi.notifications('cursor-1')).resolves.toEqual(older)
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/student/notifications?before=cursor-1', expect.objectContaining({ credentials: 'include' }))
  })

  it('keeps older rows and local read state during a first-page refresh', () => {
    const loaded = mergeNotificationPages(structuredClone(first), structuredClone(older), 'older')
    loaded.items[0].readAt = '2026-11-30T00:01:00Z'
    loaded.unreadCount = 1
    const refreshed = mergeNotificationPages(loaded, first, 'refresh')
    expect(refreshed.items.map((item) => item.id)).toEqual(['new', 'old'])
    expect(refreshed.items[0].readAt).toBe('2026-11-30T00:01:00Z')
    expect(refreshed.hasMore).toBe(false)
    expect(refreshed.unreadCount).toBe(1)
  })
})
