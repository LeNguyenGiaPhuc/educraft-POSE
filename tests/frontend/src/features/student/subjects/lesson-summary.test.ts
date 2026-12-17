import { afterEach, describe, expect, it, vi } from 'vitest'
import { studentApi } from '../../../../../../frontend/src/lib/api/student'

afterEach(() => vi.unstubAllGlobals())

describe('Student lesson summary API', () => {
  it('requests a generated summary and keeps its source references', async () => {
    const summary = {
      summary: 'Nhà Lý dời đô về Thăng Long.',
      sources: [{ segmentId: 'segment-1', materialName: 'Đại Việt.docx', position: 'Trang 1', excerpt: 'Nhà Lý dời đô về Thăng Long.' }],
    }
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: summary }), { status: 200, headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(studentApi.summarizeLesson('lesson-1')).resolves.toEqual(summary)
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/student/lessons/lesson-1/summary', expect.objectContaining({ method: 'POST', credentials: 'include' }))
  })

  it('shows the server error when AI is unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message: 'Gemini không thể xử lý yêu cầu hiện tại.' } }), { status: 502, headers: { 'content-type': 'application/json' } })))

    await expect(studentApi.summarizeLesson('lesson-1')).rejects.toMatchObject({ status: 502, message: 'Gemini không thể xử lý yêu cầu hiện tại.' })
  })
})
