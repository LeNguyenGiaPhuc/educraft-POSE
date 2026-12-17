import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../../../../frontend/src/lib/api/client'
import { studentApi } from '../../../../../frontend/src/lib/api/student'

afterEach(() => vi.unstubAllGlobals())

describe('Student API uses the shared HTTP client', () => {
  it('returns the response data and serializes JSON once', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { id: 'turn-1' } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(studentApi.sendGlobalChatTurn('Xin chào', 'subject-1')).resolves.toEqual({ id: 'turn-1' })
    const request = fetchMock.mock.calls[0][1] as RequestInit
    expect(JSON.parse(request.body as string)).toEqual({ question: 'Xin chào', classroomSubjectId: 'subject-1' })
  })

  it('uses the shared ApiError for server and network errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: 'FORBIDDEN', message: 'Không có quyền' } }), {
      status: 403,
      headers: { 'content-type': 'application/json' },
    })))
    await expect(studentApi.workspace()).rejects.toMatchObject<ApiError>({ status: 403, code: 'FORBIDDEN' })

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
    await expect(studentApi.workspace()).rejects.toMatchObject<ApiError>({ status: 0, code: 'NETWORK_ERROR' })
  })

  it('sends notebook images as FormData without JSON encoding', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { id: 'submission-1' } }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }))
    vi.stubGlobal('fetch', fetchMock)

    await studentApi.saveNotebookImages('activity-1', [], 'append')
    const request = fetchMock.mock.calls[0][1] as RequestInit
    expect(request.body).toBeInstanceOf(FormData)
    expect((request.body as FormData).get('mode')).toBe('append')
    expect((request.headers as Headers).has('Content-Type')).toBe(false)
  })
})

it('reads and downloads an exact source through the shared authenticated client', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ data: { segmentId: 's1', version: { number: 1 } } }), { headers: { 'content-type': 'application/json' } }))
    .mockResolvedValueOnce(new Response('V1', { headers: { 'content-type': 'application/pdf', 'content-disposition': "attachment; filename*=UTF-8''%C4%90%E1%BA%A1i%20Vi%E1%BB%87t.pdf" } }))
  vi.stubGlobal('fetch', fetchMock)
  await expect(studentApi.source('s1')).resolves.toMatchObject({ segmentId: 's1', version: { number: 1 } })
  const download = await studentApi.downloadSource('s1')
  expect(await download.blob.text()).toBe('V1')
  expect(download.fileName).toBe('Đại Việt.pdf')
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/v1/student/sources/s1', '/api/v1/student/sources/s1/download'])
  expect(fetchMock.mock.calls.every(([, options]) => options.credentials === 'include')).toBe(true)
})

it('serializes self-practice history filters and cursors through the shared client', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { items: [], nextCursor: null } }), { headers: { 'content-type': 'application/json' } }))
  vi.stubGlobal('fetch', fetchMock)
  await studentApi.practiceHistory({ scope: 'history', subjectId: 'cs', exerciseType: 'WRITTEN', before: 'cursor' })
  expect(fetchMock).toHaveBeenCalledWith('/api/v1/student/practice-sessions?scope=history&subjectId=cs&exerciseType=WRITTEN&before=cursor', expect.objectContaining({ credentials: 'include' }))
})
