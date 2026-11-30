import { afterEach, describe, expect, it, vi } from 'vitest'
import { teacherResultsApi, type TeacherStudentAiSummary } from '../../../../../../frontend/src/lib/api/teacher/results'

afterEach(() => vi.unstubAllGlobals())

const summary: TeacherStudentAiSummary = {
  status: 'READY',
  summary: 'Học sinh tập trung vào nguyên nhân và mốc thời gian của bài học.',
  topics: [{ label: 'Nhà Lý', count: 3 }],
  learningSignals: ['Cần củng cố trình tự các mốc lịch sử.'],
  promptCount: 4,
  requestedVersion: 2,
  processedVersion: 2,
  generatedAt: '2026-11-30T08:00:00.000Z',
}

describe('Teacher rolling AI summary API', () => {
  it('loads a student summary for the assigned classroom subject', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: summary }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(teacherResultsApi.getStudentAiSummary('class-subject-1', 'student-1')).resolves.toEqual(summary)
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/teacher/classroom-subjects/class-subject-1/students/student-1/ai-summary', expect.objectContaining({ credentials: 'include' }))
  })

  it('requests retry only through the explicit retry endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { status: 'PENDING', requestedVersion: 3 } }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(teacherResultsApi.retryStudentAiSummary('class-subject-1', 'student-1')).resolves.toEqual({ status: 'PENDING', requestedVersion: 3 })
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/teacher/classroom-subjects/class-subject-1/students/student-1/ai-summary/retry', expect.objectContaining({ method: 'POST', credentials: 'include' }))
  })
})
