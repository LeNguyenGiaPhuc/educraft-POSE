import { useState, type FormEvent } from 'react'
import { BookOpen, History, MessageCircle, Send } from 'lucide-react'
import { useSearchParams } from 'react-router'
import type { StudentConversation, StudentWorkspace } from '../../../api/client'
import { studentApi } from '../../../api/client'
import { useApiData } from '../../../api/useApiData'
import { StudentScenarioControl } from '../ScenarioControl'
import { useStudentScenario } from '../useStudentScenario'
import { AssistantSubjectSelector } from './AssistantSubjectSelector'
import './assistant.css'

export function AssistantPage() {
  const { scenario } = useStudentScenario()
  const [params, setParams] = useSearchParams()
  const [draft, setDraft] = useState('')
  const [conversationSnapshot, setConversationSnapshot] = useState<StudentConversation[] | null>(null)
  const [notice, setNotice] = useState('')
  const [sending, setSending] = useState(false)
  const { data: workspace, loading: workspaceLoading, error: workspaceError } = useApiData<StudentWorkspace>('/student/workspace')
  const { data: conversations, loading, error } = useApiData<StudentConversation[]>('/student/conversations')
  const conversationItems = conversationSnapshot ?? conversations ?? []
  const requestedClassHistory = params.get('class') === 'history' || scenario === 'history-only'
  const visible = conversationItems.filter((conversation) => requestedClassHistory
    ? workspace?.history.some((membership) => membership.classroom.id === conversation.classroom_id)
    : true)
  const selectedId = params.get('conversation')
  const selected = visible.find((conversation) => conversation.id === selectedId)
    ?? visible.find((conversation) => conversation.classroom_id === workspace?.current?.classroom.id)
    ?? visible[0]
  const isCurrentConversation = Boolean(selected && selected.classroom_id === workspace?.current?.classroom.id)
  const requestedSubjectId = params.get('subject') ?? ''
  const selectedCurrentSubject = workspace?.current?.subjects.find((subject) => subject.id === requestedSubjectId)
  const requestedSubject = selectedCurrentSubject
    ?? workspace?.history.flatMap((membership) => membership.subjects).find((subject) => subject.id === requestedSubjectId)
  const subjectClassroomId = selectedCurrentSubject
    ? workspace?.current?.classroom.id
    : workspace?.history.find((membership) => membership.subjects.some((subject) => subject.id === requestedSubjectId))?.classroom.id
  const contextMatches = !requestedSubjectId || Boolean(requestedSubject && selected?.classroom_id === subjectClassroomId)

  function selectConversation(id: string) {
    const updated = new URLSearchParams(params)
    updated.delete('view')
    updated.set('conversation', id)
    setParams(updated)
    setDraft('')
    setNotice('')
  }

  function selectSubject(subjectId: string) {
    const updated = new URLSearchParams(params)
    if (subjectId) updated.set('subject', subjectId)
    else updated.delete('subject')
    setParams(updated)
    setNotice('')
  }

  async function refreshConversationsInBackground() {
    const latest = await studentApi.conversations()
    setConversationSnapshot(latest)
    return latest
  }

  async function createConversation() {
    if (!workspace?.current) return
    setNotice('')
    try {
      const conversation = await studentApi.createConversation(workspace.current.classroom.id)
      try {
        await refreshConversationsInBackground()
      } catch {
        setNotice('Đã tạo cuộc trò chuyện nhưng chưa thể làm mới danh sách. Hãy mở lại trang nếu chưa thấy hội thoại mới.')
      }
      const updated = new URLSearchParams(params)
      updated.delete('class')
      updated.delete('view')
      updated.set('conversation', conversation.id)
      setParams(updated)
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Không tạo được cuộc trò chuyện.')
    }
  }

  async function sendQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected || !isCurrentConversation || !selectedCurrentSubject || !draft.trim()) return
    setSending(true)
    setNotice('')
    try {
      const result = await studentApi.sendChatTurn(selected.id, draft.trim(), selectedCurrentSubject.id)
      setNotice(result.message)
      setDraft('')
      try {
        await refreshConversationsInBackground()
      } catch {
        setNotice(`${result.message} Hội thoại đã được lưu nhưng danh sách chưa thể làm mới.`)
      }
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Không gửi được câu hỏi. Nội dung vẫn còn trong ô nhập.')
    } finally {
      setSending(false)
    }
  }

  if (workspaceLoading || loading) return <div className="page-content student-page"><p role="status">Đang tải hội thoại…</p></div>
  if (workspaceError || error) return <div className="page-content student-page"><section className="panel student-empty" role="alert"><h2>Không tải được hội thoại</h2><p>{workspaceError || error}</p></section></div>
  if (!workspace) return null

  return <div className="page-content student-page sa-assistant">
    <header className="page-heading assistant-heading student-studio-hero"><div><h1>Trợ lý AI & lịch sử hỏi đáp</h1></div></header>
    <StudentScenarioControl />
    {requestedSubject && <div className="assistant-context-chip">{requestedSubject.name}</div>}
    <div className="assistant-workspace">
      <aside className="panel assistant-conversation-list"><div className="assistant-list-title"><History aria-hidden="true" size={18} /><strong>Cuộc trò chuyện</strong><button type="button" className="student-action secondary" onClick={createConversation} disabled={!workspace.current}>Tạo mới</button></div>
        {visible.length ? visible.map((conversation) => {
          const firstQuestion = conversation.turns.flatMap((turn) => turn.messages).find((message) => message.role === 'USER')?.content
          return <button type="button" key={conversation.id} aria-pressed={selected?.id === conversation.id} onClick={() => selectConversation(conversation.id)}><strong>{firstQuestion?.slice(0, 52) || 'Cuộc trò chuyện mới'}</strong><span>{conversation.classroom.name}</span><small>{new Date(conversation.updated_at).toLocaleString('vi-VN')}</small></button>
        }) : <p className="student-muted">Chưa có cuộc trò chuyện đã lưu.</p>}
      </aside>
      {!selected ? <section className="panel sc-empty"><MessageCircle aria-hidden="true" size={28} /><h2>Chưa có cuộc trò chuyện</h2><p>{workspace.current ? 'Tạo cuộc trò chuyện mới để bắt đầu.' : 'Em chưa có lớp hiện tại.'}</p></section> : <section className="panel assistant-chat-panel"><div className="assistant-chat-head"><span className="assistant-avatar"><MessageCircle aria-hidden="true" size={18} /></span><div><strong>{selected.classroom.name}</strong><small>{isCurrentConversation ? 'Lớp hiện tại' : 'Lớp cũ · chỉ đọc'}</small></div>{!isCurrentConversation && <span className="student-badge muted">Đã lưu</span>}</div>
        {isCurrentConversation && <AssistantSubjectSelector subjects={workspace.current?.subjects ?? []} value={selectedCurrentSubject?.id ?? ''} onChange={selectSubject} disabled={sending} />}
        <ol className="sc-messages" aria-label="Nội dung cuộc trò chuyện">{selected.turns.flatMap((turn) => turn.messages.map((message) => <li key={message.id} className={`sc-message ${message.role === 'USER' ? 'student' : 'assistant'}`}><strong>{message.role === 'USER' ? 'Em' : 'Trợ lý EduCraft'}</strong><p>{message.content}</p>{message.citations.map((citation) => <a key={`${message.id}-${citation.segment.id}`} href={`#chat-source-${message.id}-${citation.segment.id}`}>Nguồn · {citation.segment.position_label}</a>)}</li>))}</ol>
        {isCurrentConversation ? <form className="sc-composer" onSubmit={sendQuestion}><label htmlFor="student-chat-draft">Câu hỏi cho trợ lý học tập</label><textarea id="student-chat-draft" value={draft} maxLength={2000} rows={3} onChange={(event) => setDraft(event.target.value)} placeholder={selectedCurrentSubject ? `Hỏi về môn ${selectedCurrentSubject.name}...` : 'Chọn môn học trước khi đặt câu hỏi...'} /><div><button type="submit" disabled={!selectedCurrentSubject || !draft.trim() || sending}><Send size={15} /> {sending ? 'Đang lưu câu hỏi…' : 'Gửi câu hỏi'}</button></div><p>Trợ lý chỉ trả lời trong phạm vi môn đã chọn và học liệu đã công bố. Lời chào ngắn được chấp nhận; câu hỏi ngoài môn sẽ bị từ chối.</p></form> : <p className="student-notice">Hội thoại lớp đã học chỉ để xem lại, không nhận thêm câu hỏi.</p>}
        {notice && <p className="student-notice" role="status">{notice}</p>}
        {selected.turns.flatMap((turn) => turn.messages.flatMap((message) => message.citations.map((citation) => ({ message, citation })))).length > 0 && <section className="sc-sources"><h2><BookOpen aria-hidden="true" size={17} /> Nguồn học liệu</h2>{selected.turns.flatMap((turn) => turn.messages.flatMap((message) => message.citations.map((citation) => ({ message, citation })))).map(({ message, citation }) => <div id={`chat-source-${message.id}-${citation.segment.id}`} key={`${message.id}-${citation.segment.id}`}>{citation.segment.position_label}</div>)}</section>}
      </section>}
    </div>
    {!contextMatches && <p className="student-notice">Ngữ cảnh môn học không khớp với lớp của hội thoại đã chọn.</p>}
  </div>
}
