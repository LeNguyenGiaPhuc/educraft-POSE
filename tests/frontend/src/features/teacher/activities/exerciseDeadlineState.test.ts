import { describe, expect, it } from 'vitest'
import {
  exercisePublishBlockMessage,
  validateExerciseDeadlineForPublish,
} from '../../../../../../frontend/src/features/teacher/activities/exerciseDeadlineState'

describe('exercise deadline validation', () => {
  const now = new Date('2026-11-30T10:00:00')

  it('requires a deadline when publishing', () => {
    expect(validateExerciseDeadlineForPublish('', now)).toBe('Hạn nộp là bắt buộc khi công bố hoạt động.')
  })

  it('rejects malformed and past deadlines', () => {
    expect(validateExerciseDeadlineForPublish('not-a-date', now)).toBe('Hạn nộp phải là thời điểm hợp lệ.')
    expect(validateExerciseDeadlineForPublish('2026-11-30T09:59', now)).toBe('Hạn nộp phải nằm trong tương lai.')
  })

  it('accepts a future local deadline', () => {
    expect(validateExerciseDeadlineForPublish('2026-11-30T10:01', now)).toBeNull()
  })

  it('explains why publication is blocked from the final review step', () => {
    expect(exercisePublishBlockMessage('2026-11-30T09:59', now)).toBe(
      'Không thể công bố hoạt động: Hạn nộp phải nằm trong tương lai.'
    )
    expect(exercisePublishBlockMessage('2026-11-30T10:01', now)).toBeNull()
  })
})
