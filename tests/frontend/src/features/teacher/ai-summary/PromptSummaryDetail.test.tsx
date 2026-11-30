import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { PromptSummaryDetail } from '../../../../../../frontend/src/features/teacher/ai-summary/PromptSummaryDetail'

describe('PromptSummaryDetail', () => {
  it('does not flash raw prompt topics before the first rolling summary response', () => {
    const html = renderToStaticMarkup(<MemoryRouter><PromptSummaryDetail
      student={{ studentId: 'student-1', studentName: 'An', classroomId: 'class-1', classroomName: '11A2', subjectId: 'subject-1', subjectName: 'Lịch sử' }}
      academicYear="2026-2027"
      backSearch=""
    /></MemoryRouter>)

    expect(html).toContain('Đang tải tổng hợp học tập')
    expect(html).not.toContain('Chủ đề thô từ cuộc trò chuyện')
    expect(html).not.toContain('Chủ đề đã hỏi')
  })

  it('keeps processing state compact until a generated snapshot exists', () => {
    const html = renderToStaticMarkup(<MemoryRouter><PromptSummaryDetail
      student={{ studentId: 'student-1', studentName: 'An', classroomId: 'class-1', classroomName: '11A2', subjectId: 'subject-1', subjectName: 'Lịch sử' }}
      summary={{ status: 'PROCESSING', summary: null, topics: [], learningSignals: [], promptCount: 4, requestedVersion: 2, processedVersion: 1, generatedAt: null }}
      academicYear="2026-2027"
      backSearch=""
    /></MemoryRouter>)

    expect(html).toContain('Đang cập nhật tổng hợp AI')
    expect(html).not.toContain('Chủ đề thô từ cuộc trò chuyện')
    expect(html).not.toContain('Chủ đề đã hỏi')
  })

  it('shows the rolling summary and teaching signals without raw chat', () => {
    const html = renderToStaticMarkup(<MemoryRouter><PromptSummaryDetail
      student={{ studentId: 'student-1', studentName: 'An', classroomId: 'class-1', classroomName: '11A2', subjectId: 'subject-1', subjectName: 'Lịch sử' }}
      summary={{
        status: 'READY',
        summary: 'Học sinh tập trung vào nguyên nhân và mốc thời gian.',
        topics: [{ label: 'Nhà Lý', count: 3 }],
        learningSignals: ['Cần củng cố trình tự các mốc lịch sử.'],
        promptCount: 4,
        requestedVersion: 2,
        processedVersion: 2,
        generatedAt: '2026-11-30T08:00:00.000Z',
      }}
      academicYear="2026-2027"
      backSearch=""
      onRetry={vi.fn()}
      retrying={false}
    /></MemoryRouter>)

    expect(html).toContain('Học sinh tập trung vào nguyên nhân và mốc thời gian.')
    expect(html).toContain('Cần củng cố trình tự các mốc lịch sử.')
    expect(html).toContain('Nhà Lý')
    expect(html).not.toContain('Đã cập nhật tổng hợp AI')
    expect(html).not.toContain('Nội dung cuộc trò chuyện')
  })

  it('offers retry only when the rolling summary failed', () => {
    const html = renderToStaticMarkup(<MemoryRouter><PromptSummaryDetail
      student={{ studentId: 'student-1', studentName: 'An', classroomId: 'class-1', classroomName: '11A2', subjectId: 'subject-1', subjectName: 'Lịch sử' }}
      summary={{ status: 'FAILED', summary: 'Bản tóm tắt gần nhất.', topics: [], learningSignals: [], promptCount: 2, requestedVersion: 3, processedVersion: 2, generatedAt: '2026-11-29T08:00:00.000Z' }}
      academicYear="2026-2027"
      backSearch=""
      onRetry={vi.fn()}
      retrying={false}
    /></MemoryRouter>)

    expect(html).toContain('Thử lại tổng hợp AI')
    expect(html).not.toContain('Đang cập nhật')
  })

  it('keeps the last valid snapshot visible and labels it during a refresh', () => {
    const html = renderToStaticMarkup(<MemoryRouter><PromptSummaryDetail
      student={{ studentId: 'student-1', studentName: 'An', classroomId: 'class-1', classroomName: '11A2', subjectId: 'subject-1', subjectName: 'Lịch sử' }}
      summary={{ status: 'PROCESSING', summary: 'Bản tổng hợp gần nhất.', topics: [{ label: 'Nhà Lý', count: 2 }], learningSignals: [], promptCount: 3, requestedVersion: 3, processedVersion: 2, generatedAt: '2026-11-29T08:00:00.000Z' }}
      academicYear="2026-2027"
      backSearch=""
    /></MemoryRouter>)

    expect(html).toContain('Bản tổng hợp gần nhất.')
    expect(html).toContain('Đang cập nhật; hiển thị bản tổng hợp gần nhất')
    expect(html).toContain('Nhà Lý')
  })
})
