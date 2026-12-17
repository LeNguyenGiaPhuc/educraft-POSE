import { useCallback, useEffect, useState } from 'react'
import { studentApi, type StudentChatMessage, type StudentChatTimeline } from '../../../lib/api/student'

const emptyTimeline: StudentChatTimeline = {
  messages: [],
  subjects: [],
  readOnly: true,
  hasMore: false,
  nextCursor: null,
}

export function useStudentChat(open: boolean, historyScope = false) {
  const [timeline, setTimeline] = useState<StudentChatTimeline>(emptyTimeline)
  const [loading, setLoading] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [draft, setDraft] = useState('')

  const load = useCallback(async (before?: string) => {
    if (before) setLoadingOlder(true)
    else setLoading(true)
    try {
      const next = await studentApi.chat(50, before)
      setTimeline((current) => before
        ? { ...next, messages: [...next.messages, ...current.messages] }
        : next)
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không tải được cuộc trò chuyện.')
    } finally {
      if (before) setLoadingOlder(false)
      else setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (open) void load()
  }, [load, open])

  const send = useCallback(async (classroomSubjectId: string) => {
    const question = draft.trim()
    if (!question || !classroomSubjectId || sending || timeline.readOnly || historyScope) return

    const createdAt = new Date().toISOString()
    const optimisticId = `local-user-${Date.now()}`
    const optimistic: StudentChatMessage = {
      id: optimisticId,
      conversationId: null,
      role: 'USER',
      content: question,
      status: 'PENDING',
      classroomSubjectId,
      createdAt,
      citations: [],
    }
    setTimeline((current) => ({ ...current, messages: [...current.messages, optimistic] }))
    setDraft('')
    setNotice('')
    setSending(true)
    try {
      const result = await studentApi.sendGlobalChatTurn(question, classroomSubjectId)
      const assistant: StudentChatMessage = {
        id: `${result.id}-assistant`,
        conversationId: null,
        role: 'ASSISTANT',
        content: result.message,
        status: result.status,
        classroomSubjectId,
        createdAt: result.completedAt ?? result.createdAt,
        citations: result.citations.map((citation) => ({
          segmentId: citation.segmentId,
          excerpt: citation.excerpt,
          label: citation.label ?? 'Nguồn học liệu',
        })),
      }
      setTimeline((current) => ({
        ...current,
        messages: [...current.messages.map((message) => message.id === optimisticId ? { ...message, status: result.status } : message), assistant],
      }))
      if (result.status === 'FAILED') setNotice(result.message)
    } catch (reason) {
      setDraft((current) => current || question)
      setNotice(reason instanceof Error ? reason.message : 'Không gửi được câu hỏi. Câu hỏi đã được giữ lại để em thử gửi lại.')
      setTimeline((current) => ({
        ...current,
        messages: current.messages.map((message) => message.id === optimisticId ? { ...message, status: 'FAILED' } : message),
      }))
    } finally {
      setSending(false)
    }
  }, [draft, sending, timeline.readOnly, historyScope])

  return {
    timeline,
    loading,
    loadingOlder,
    sending,
    error,
    notice,
    draft,
    setDraft,
    setNotice,
    send,
    loadOlder: timeline.hasMore && timeline.nextCursor ? () => void load(timeline.nextCursor!) : undefined,
  }
}
