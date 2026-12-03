import { describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router'
import { renderToStaticMarkup } from 'react-dom/server'
import { studentApi, type StudentChatTimeline } from '../../../../../../frontend/src/lib/api/student'
import { StudentAssistantDrawerView } from '../../../../../../frontend/src/features/student/assistant/StudentAssistantDrawer'

describe('Student assistant drawer', () => {
  it('loads the merged chat timeline through the global chat contract', async () => {
    const timeline: StudentChatTimeline = {
      messages: [],
      subjects: [{ id: 'subject-1', name: 'Lịch sử', classroomId: 'class-1', classroomName: '11A2 Demo' }],
      readOnly: false,
      hasMore: false,
      nextCursor: null,
    }
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: timeline }), { status: 200, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(studentApi.chat()).resolves.toEqual(timeline)
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/student/chat?limit=50', expect.objectContaining({ credentials: 'include' }))
  })

  it('renders one chronological timeline without conversation creation controls', () => {
    const html = renderToStaticMarkup(<MemoryRouter initialEntries={['/student/activities?class=history&assistant=open&view=results']}><StudentAssistantDrawerView
      open
      subjects={[{ id: 'subject-1', name: 'Lịch sử', classroomId: 'class-1', classroomName: '11A2 Demo' }]}
      selectedSubjectId="subject-1"
      messages={[{
        id: 'message-1', conversationId: 'conversation-1', role: 'USER', content: 'Nhà Lý dời đô khi nào?', status: 'ANSWERED',
        classroomSubjectId: 'subject-1', createdAt: '2026-11-30T08:00:00.000Z', citations: [{ segmentId: 's1', excerpt: 'Bằng chứng', label: 'Trang 1' }],
      }]}
      readOnly={false}
      loading={false}
      sending={false}
      error=""
      notice=""
      draft=""
      hasMore={false}
      onOpen={() => {}}
      onClose={() => {}}
      onSelectSubject={() => {}}
      onDraftChange={() => {}}
      onSend={() => {}}
      onLoadOlder={() => {}}
    /></MemoryRouter>)

    expect(html).toContain('Trợ lý học tập')
    expect(html).toContain('citation=s1')
    expect(html).toContain('class=history&amp;assistant=open&amp;view=results')
    expect(html).toContain('Nhà Lý dời đô khi nào?')
    expect(html).not.toContain('Tạo mới')
    expect(html).not.toContain('Cuộc trò chuyện')
  })
})
