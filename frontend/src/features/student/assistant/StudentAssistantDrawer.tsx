import { StudentSourceLink } from '../sources/StudentSourceDialog'
import { useEffect, useRef, type FormEvent } from 'react'
import { ArrowDown, BookOpen, LoaderCircle, MessageCircle, Send, X } from 'lucide-react'
import { useSearchParams } from 'react-router'
import type { StudentChatMessage, StudentChatSubject } from '../../../lib/api/student'
import { formatVietnamDateTime as messageTime } from '../../../lib/date/format'
import { AssistantSubjectSelector } from './AssistantSubjectSelector'
import { useStudentChat } from './useStudentChat'
import './assistant.css'

export type StudentAssistantDrawerViewProps = {
  open: boolean
  subjects: StudentChatSubject[]
  selectedSubjectId: string
  messages: StudentChatMessage[]
  readOnly: boolean
  loading: boolean
  loadingOlder?: boolean
  sending: boolean
  error: string
  notice: string
  draft: string
  hasMore: boolean
  onOpen: () => void
  onClose: () => void
  onSelectSubject: (subjectId: string) => void
  onDraftChange: (value: string) => void
  onSend: (event: FormEvent<HTMLFormElement>) => void
  onLoadOlder: () => void
}

export function StudentAssistantDrawerView({
  open, subjects, selectedSubjectId, messages, readOnly, loading, loadingOlder = false, sending, error, notice, draft,
  hasMore, onOpen, onClose, onSelectSubject, onDraftChange, onSend, onLoadOlder,
}: StudentAssistantDrawerViewProps) {
  const messagesRef = useRef<HTMLElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const lastFocusedRef = useRef<HTMLElement | null>(null)
  const wasOpenRef = useRef(false)
  const olderScrollRef = useRef<{ distanceFromBottom: number; messageCount: number } | null>(null)

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      lastFocusedRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      window.requestAnimationFrame(() => closeButtonRef.current?.focus())
    } else if (!open && wasOpenRef.current) {
      const target = lastFocusedRef.current
      lastFocusedRef.current = null
      if (target && document.contains(target)) window.requestAnimationFrame(() => target.focus())
    }
    wasOpenRef.current = open
  }, [open])

  useEffect(() => {
    if (!open || !messagesRef.current) return
    const olderScroll = olderScrollRef.current
    if (olderScroll && !loadingOlder) {
      if (messages.length !== olderScroll.messageCount) {
        messagesRef.current.scrollTop = messagesRef.current.scrollHeight - olderScroll.distanceFromBottom
      }
      olderScrollRef.current = null
      return
    }
    if (loadingOlder) return
    messagesRef.current.scrollTop = messagesRef.current.scrollHeight
  }, [messages.length, loadingOlder, open])

  function loadOlder() {
    if (messagesRef.current) {
      olderScrollRef.current = {
        distanceFromBottom: messagesRef.current.scrollHeight - messagesRef.current.scrollTop,
        messageCount: messages.length,
      }
    }
    onLoadOlder()
  }

  const selectedSubject = subjects.find((subject) => subject.id === selectedSubjectId)

  return <>
    <button type="button" className={`student-chat-launcher${open ? ' is-open' : ''}`} aria-label={open ? 'Đóng trợ lý học tập' : 'Mở trợ lý học tập'} aria-expanded={open} onClick={open ? onClose : onOpen}>
      <MessageCircle size={20} /> <span>Trợ lý học tập</span>
    </button>
    {open && <>
      <div className="student-chat-backdrop" aria-hidden="true" onClick={onClose} />
      <aside className="student-chat-drawer" role="dialog" aria-modal="true" aria-labelledby="student-chat-title">
        <header className="student-chat-header">
          <div className="student-chat-identity"><span className="student-chat-avatar"><MessageCircle size={19} /></span><div><span className="student-overline">EDUCRAFT AI</span><h2 id="student-chat-title">Trợ lý học tập</h2></div></div>
          <button ref={closeButtonRef} type="button" className="student-chat-close" aria-label="Đóng trợ lý học tập" data-chat-close onClick={onClose}><X size={19} /></button>
        </header>
        <div className="student-chat-subject-bar"><span>Môn học</span><strong>{selectedSubject ? `${selectedSubject.name} · ${selectedSubject.classroomName}` : 'Chọn môn học'}</strong></div>
        <section ref={messagesRef} className="student-chat-body" aria-label="Nội dung cuộc trò chuyện">
          {hasMore && <button type="button" className="student-chat-load-older" onClick={loadOlder} disabled={loadingOlder}>{loadingOlder ? <LoaderCircle className="spin" size={14} /> : <ArrowDown size={14} />} {loadingOlder ? 'Đang tải…' : 'Tải tin nhắn cũ hơn'}</button>}
          {loading && <p className="student-chat-state" role="status"><LoaderCircle className="spin" size={18} /> Đang tải cuộc trò chuyện…</p>}
          {error && <p className="student-chat-state is-error" role="alert">{error}</p>}
          {!loading && !error && !messages.length && <p className="student-chat-state"><BookOpen size={22} /> Chưa có câu hỏi nào. Hãy chọn môn học để bắt đầu.</p>}
          <ol className="student-chat-messages">
            {messages.map((message) => <li key={message.id} className={`student-chat-message ${message.role === 'USER' ? 'is-user' : 'is-assistant'}`}>
              <div className="student-chat-message-meta"><strong>{message.role === 'USER' ? 'Em' : 'Trợ lý EduCraft'}</strong><time>{messageTime(message.createdAt)}</time></div>
              <p>{message.content}</p>
              {message.citations.length > 0 && <div className="student-chat-citations">{message.citations.map((citation) => <details key={`${message.id}-${citation.segmentId}`}><summary><BookOpen size={13} /> {citation.label}</summary><blockquote>{citation.excerpt}</blockquote><StudentSourceLink segmentId={citation.segmentId}>Mở nguồn</StudentSourceLink></details>)}</div>}
            </li>)}
          </ol>
        </section>
        {readOnly ? <p className="student-chat-readonly">Em đang xem lại lịch sử học tập. Chat mới chỉ mở khi có lớp hiện tại.</p> : <form className="student-chat-composer" onSubmit={onSend}>
          <AssistantSubjectSelector subjects={subjects} value={selectedSubjectId} onChange={onSelectSubject} disabled={sending} />
          <textarea aria-label="Câu hỏi cho trợ lý học tập" value={draft} onChange={(event) => onDraftChange(event.target.value)} maxLength={2000} rows={3} placeholder={selectedSubjectId ? 'Hỏi về bài học và học liệu đã công bố…' : 'Chọn môn học trước khi đặt câu hỏi…'} />
          <div className="student-chat-composer-footer"><small>Trợ lý chỉ trả lời trong phạm vi môn đang chọn và học liệu đã công bố.</small><button type="submit" className="student-action student-chat-send" disabled={!selectedSubjectId || !draft.trim() || sending}>{sending ? <LoaderCircle className="spin" size={15} /> : <Send size={15} />} {sending ? 'Đang trả lời…' : 'Gửi câu hỏi'}</button></div>
          {notice && <p className="student-chat-notice" role="status">{notice}</p>}
        </form>}
      </aside>
    </>}
  </>
}

export function StudentAssistantDrawer() {
  const [params, setParams] = useSearchParams()
  const open = params.get('assistant') === 'open'
  const historyScope = params.get('class') === 'history' || params.get('scenario') === 'history-only'
  const { timeline, loading, loadingOlder, sending, error, notice, draft, setDraft, send, loadOlder } = useStudentChat(open, historyScope)
  const effectiveReadOnly = timeline.readOnly || historyScope
  const requestedSubjectId = params.get('subject') ?? ''
  const selectedSubjectId = timeline.subjects.some((subject) => subject.id === requestedSubjectId) ? requestedSubjectId : ''

  useEffect(() => {
    if (!open) return
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !params.get('citation')) setParams((current) => { const next = new URLSearchParams(current); next.delete('assistant'); return next }) }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [open, setParams, params])

  function setOpen(nextOpen: boolean) {
    setParams((current) => {
      const next = new URLSearchParams(current)
      if (nextOpen) next.set('assistant', 'open')
      else next.delete('assistant')
      return next
    })
  }

  function selectSubject(subjectId: string) {
    setParams((current) => {
      const next = new URLSearchParams(current)
      next.set('assistant', 'open')
      if (subjectId) next.set('subject', subjectId)
      else next.delete('subject')
      return next
    })
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (effectiveReadOnly) return
    void send(selectedSubjectId)
  }

  return <StudentAssistantDrawerView
    open={open}
    subjects={timeline.subjects}
    selectedSubjectId={selectedSubjectId}
    messages={timeline.messages}
    readOnly={effectiveReadOnly}
    loading={loading}
    loadingOlder={loadingOlder}
    sending={sending}
    error={error}
    notice={notice}
    draft={draft}
    hasMore={timeline.hasMore}
    onOpen={() => setOpen(true)}
    onClose={() => setOpen(false)}
    onSelectSubject={selectSubject}
    onDraftChange={setDraft}
    onSend={submit}
    onLoadOlder={() => loadOlder?.()}
  />
}
