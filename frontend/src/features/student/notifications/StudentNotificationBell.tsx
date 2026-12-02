import { useCallback, useEffect, useRef, useState } from 'react'
import { Bell, Check, X } from 'lucide-react'
import { useNavigate } from 'react-router'
import { studentApi, type StudentNotifications } from '../../../lib/api/student'
import { formatVietnamDateTime } from '../../../lib/date/format'
import { mergeNotificationPages } from './notification-pages'
import './notifications.css'

export function StudentNotificationBell() {
  const navigate = useNavigate()
  const rootRef = useRef<HTMLDivElement>(null)
  const bellRef = useRef<HTMLButtonElement>(null)
  const closeBtnRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<StudentNotifications>({ items: [], unreadCount: 0, hasMore: false, nextCursor: null })
  const [loading, setLoading] = useState(true)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [error, setError] = useState('')

  const refresh = useCallback(async (reset = false) => {
    try {
      const next = await studentApi.notifications()
      setData((current) => mergeNotificationPages(current, next, reset || !current.items.length ? 'reset' : 'refresh'))
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không tải được thông báo.')
    } finally { setLoading(false) }
  }, [])

  async function loadOlder() {
    if (loadingOlder || !data.nextCursor) return
    setLoadingOlder(true)
    setError('')
    try {
      const next = await studentApi.notifications(data.nextCursor)
      setData((current) => mergeNotificationPages(current, next, 'older'))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không tải được thông báo cũ.')
    } finally { setLoadingOlder(false) }
  }

  useEffect(() => {
    const initial = window.setTimeout(() => void refresh(), 0)
    const interval = window.setInterval(() => void refresh(), 60_000)
    const onFocus = () => void refresh()
    window.addEventListener('focus', onFocus)
    return () => { window.clearTimeout(initial); window.clearInterval(interval); window.removeEventListener('focus', onFocus) }
  }, [refresh])

  useEffect(() => {
    if (!open) return
    const opened = window.setTimeout(() => {
      void refresh(true)
      closeBtnRef.current?.focus()
    }, 0)
    const close = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        window.requestAnimationFrame(() => bellRef.current?.focus())
      }
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', key)
    return () => { window.clearTimeout(opened); document.removeEventListener('mousedown', close); document.removeEventListener('keydown', key) }
  }, [open, refresh])

  function closeAndReturnFocus() {
    setOpen(false)
    window.requestAnimationFrame(() => bellRef.current?.focus())
  }

  async function markRead(id: string) {
    await studentApi.markNotificationRead(id, true)
    setData((current) => ({
      unreadCount: Math.max(0, current.unreadCount - (current.items.find((item) => item.id === id)?.readAt ? 0 : 1)),
      items: current.items.map((item) => item.id === id ? { ...item, readAt: new Date().toISOString() } : item),
      hasMore: current.hasMore,
      nextCursor: current.nextCursor,
    }))
  }

  async function openItem(item: StudentNotifications['items'][number]) {
    if (item.relatedPath) navigate(item.relatedPath)
    if (!item.readAt) await markRead(item.id)
    setOpen(false)
  }

  return <div className="student-notifications" ref={rootRef}>
    <button ref={bellRef} type="button" className="student-bell" aria-label="Mở thông báo" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
      <Bell size={19} />
      {data.unreadCount > 0 && <span className="student-bell-badge">{data.unreadCount > 9 ? '9+' : data.unreadCount}</span>}
    </button>
    {open && <section className="student-notification-popover" aria-label="Thông báo gần đây">
      <header><div><span>TRUNG TÂM CẬP NHẬT</span><h2>Thông báo</h2></div><button ref={closeBtnRef} type="button" className="student-notification-close" aria-label="Đóng thông báo" onClick={closeAndReturnFocus}><X size={18} /></button></header>
      {loading && <p role="status" className="student-notification-state">Đang tải…</p>}
      {error && <p role="alert" className="student-notification-state is-error">{error}</p>}
      {!loading && !error && !data.items.length && <p role="status" className="student-notification-state">Chưa có thông báo mới.</p>}
      <ul>{data.items.map((item) => <li key={item.id} className={item.readAt ? '' : 'is-unread'}>
        <button type="button" onClick={() => void openItem(item)}>
          <span className="notification-dot" /><span><strong>{item.title}</strong><small>{item.body}</small><time>{formatVietnamDateTime(item.createdAt)}</time></span>
        </button>
        {!item.readAt && <button type="button" className="notification-read" aria-label={`Đánh dấu đã đọc: ${item.title}`} onClick={() => void markRead(item.id)}><Check size={15} /></button>}
      </li>)}</ul>
      {data.hasMore && <div className="student-notification-footer"><button type="button" disabled={loadingOlder} onClick={() => void loadOlder()}>{loadingOlder ? 'Đang tải…' : 'Tải thêm'}</button></div>}
    </section>}
  </div>
}
