import { describe, expect, it } from 'vitest'
import {
  canDeleteActivity,
  canEditActivityContent,
  getActivitySubmissionCount,
  getWrittenAiEligibilityWarnings,
} from '../../../../../../frontend/src/features/teacher/activities/activityRules'

describe('activity rules', () => {
  it('locks content changes and deletion after the first submission', () => {
    expect(canEditActivityContent(0)).toBe(true)
    expect(canEditActivityContent(1)).toBe(false)
    expect(canDeleteActivity(0)).toBe(true)
    expect(canDeleteActivity(1)).toBe(false)
  })

  it('reads a missing activity as having no submissions', () => {
    expect(getActivitySubmissionCount('missing', [{ id: 'one', submitted: 2 }])).toBe(0)
  })

  it('warns without blocking when written questions need manual grading', () => {
    expect(getWrittenAiEligibilityWarnings([
      { markingCriteria: '', citations: [] },
      { markingCriteria: 'Nêu đúng hai ý', citations: [] },
      { markingCriteria: '', citations: [{ segmentId: 'segment-1' }] },
      { markingCriteria: 'Đủ tiêu chí', citations: [{ segmentId: 'segment-2' }] },
    ])).toEqual([
      'Câu 1 thiếu tiêu chí chấm và nguồn học liệu hợp lệ.',
      'Câu 2 chưa có nguồn học liệu hợp lệ.',
      'Câu 3 thiếu tiêu chí chấm.',
    ])
  })
})
