import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { formatCalendarEventType } from '../../../../../../frontend/src/features/student/calendar/calendarDay'
import { buildTrendChartPoints, summarizeSubjectNotebooks } from '../../../../../../frontend/src/features/student/profile/profileHelpers'

describe('Student Calendar, Profile & Practice semantics', () => {
  it('maps English calendar event enums to clear Vietnamese labels', () => {
    expect(formatCalendarEventType('LESSON')).toBe('Bài học')
    expect(formatCalendarEventType('EXERCISE')).toBe('Bài tập')
    expect(formatCalendarEventType('ACTIVITY')).toBe('Bài tập')
    expect(formatCalendarEventType('NOTEBOOK_CHECK')).toBe('Kiểm tra vở')
    expect(formatCalendarEventType('UNKNOWN_TYPE')).toBe('Sự kiện lớp')
  })

  it('builds a trend chart only for 2+ scored points and summarizes finalized notebook checks separately', () => {
    expect(
      buildTrendChartPoints([
        { id: '1', lessonTitle: 'Bài 1', occurredAt: '2026-11-20T00:00:00.000Z', earnedPoints: 8, maxPoints: 10, scorePercent: 80 },
      ]),
    ).toEqual([])

    const points = buildTrendChartPoints([
      { id: '2', lessonTitle: 'Bài 2', occurredAt: '2026-11-25T00:00:00.000Z', earnedPoints: 9, maxPoints: 10, scorePercent: 90 },
      { id: '1', lessonTitle: 'Bài 1', occurredAt: '2026-11-20T00:00:00.000Z', earnedPoints: 7, maxPoints: 10, scorePercent: 70 },
    ])
    expect(points).toHaveLength(2)
    expect(points[0].entry.id).toBe('1')
    expect(points[1].entry.id).toBe('2')
    expect(points[0].y).toBeGreaterThan(points[1].y)

    const notebookStats = summarizeSubjectNotebooks(
      [
        {
          id: 'n1',
          submitted_at: '2026-11-20T00:00:00.000Z',
          period: { activity: { activity: { title: 'Đợt 1', classroomSubject: { classroom: { id: 'c1', name: '11A2' }, subject: { id: 's1', name: 'Lịch sử' } } }, criteria: [] } },
          assessment: {
            reviewed_at: '2026-11-21T00:00:00.000Z',
            teacher_comment: null,
            evaluator: { full_name: 'Cô Hà' },
            results: [
              { status: 'RECORDED', note: null, criterion: { id: 'k1', content: 'Đủ' } },
              { status: 'NEEDS_SUPPLEMENTATION', note: null, criterion: { id: 'k2', content: 'Sơ đồ' } },
            ],
          },
        },
        {
          id: 'n2',
          submitted_at: '2026-11-22T00:00:00.000Z',
          period: { activity: { activity: { title: 'Đợt 2', classroomSubject: { classroom: { id: 'c1', name: '11A2' }, subject: { id: 's1', name: 'Lịch sử' } } }, criteria: [] } },
          assessment: null,
        },
      ],
      'c1',
      'Lịch sử',
    )
    expect(notebookStats).toEqual({ count: 1, recorded: 1, needsSupport: 1 })
  })

  it('uses learner-friendly Vietnamese copy on PracticePage without system jargon', () => {
    const practicePath = join(process.cwd(), '..', 'frontend', 'src', 'features', 'student', 'practice', 'PracticePage.tsx')
    const altPath = join(process.cwd(), 'frontend', 'src', 'features', 'student', 'practice', 'PracticePage.tsx')
    const source = readFileSync(existsSync(altPath) ? altPath : practicePath, 'utf8')

    expect(source).toContain('Chọn nội dung tự ôn')
    expect(source).toContain('Bài luyện của em')
    expect(source).toContain('Tạo bài mới')
    expect(source).not.toContain('Cấu hình phiên')
    expect(source).not.toContain('Phiên tự ôn')
    expect(source).not.toContain('(Quiz)')
  })
})
