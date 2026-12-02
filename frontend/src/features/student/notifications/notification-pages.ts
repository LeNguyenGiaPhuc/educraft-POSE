import type { StudentNotifications } from '../../../lib/api/student'

export function mergeNotificationPages(current: StudentNotifications, incoming: StudentNotifications, mode: 'older' | 'refresh' | 'reset'): StudentNotifications {
  if (mode === 'reset') return incoming
  const first = mode === 'older' ? current.items : incoming.items
  const second = mode === 'older' ? incoming.items : current.items
  const known = new Map(current.items.map((item) => [item.id, item]))
  const staleUnread = mode === 'refresh'
    ? incoming.items.filter((item) => !item.readAt && known.get(item.id)?.readAt).length
    : 0
  const items: StudentNotifications['items'] = []
  const seen = new Set<string>()
  for (const item of [...first, ...second]) {
    if (seen.has(item.id)) continue
    seen.add(item.id)
    const previous = known.get(item.id)
    items.push(previous?.readAt && !item.readAt ? { ...item, readAt: previous.readAt } : item)
  }
  return {
    items,
    unreadCount: Math.max(0, incoming.unreadCount - staleUnread),
    hasMore: mode === 'older' ? incoming.hasMore : current.hasMore,
    nextCursor: mode === 'older' ? incoming.nextCursor : current.nextCursor,
  }
}
