import { describe, expect, it } from 'vitest'
import {
  activityBuilderSteps,
  getQuestionStepError,
  getSetupStepError,
} from '../../../../../../frontend/src/features/teacher/activities/activityBuilderState'

describe('activity builder steps', () => {
  it('keeps the approved three-step presentation order', () => {
    expect(activityBuilderSteps.map((step) => step.label)).toEqual([
      'Thiết lập hoạt động',
      'Xây dựng câu hỏi',
      'Kiểm tra và công bố',
    ])
  })

  it('requires a title and a published lesson before leaving setup', () => {
    expect(getSetupStepError('', [])).toBe('Tên hoạt động không được để trống.')
    expect(getSetupStepError('Ôn tập', [])).toBe('Cần chọn ít nhất một bài học đã công bố.')
    expect(getSetupStepError('Ôn tập', ['lesson-1'])).toBe('')
  })

  it('blocks the setup step while its required deadline is missing or not in the future', () => {
    const now = new Date('2026-11-30T10:00:00')
    const setupError = (...args: unknown[]) => Reflect.apply(getSetupStepError, null, args)

    expect(setupError('Ôn tập', ['lesson-1'], '', true, now)).toBe(
      'Hạn nộp là bắt buộc khi công bố hoạt động.'
    )
    expect(setupError('Ôn tập', ['lesson-1'], '2026-11-30T09:59', true, now)).toBe(
      'Hạn nộp phải nằm trong tương lai.'
    )
    expect(setupError('Ôn tập', ['lesson-1'], '2026-11-30T10:01', true, now)).toBe('')
  })

  it('requires at least one question before review without validating final content early', () => {
    expect(getQuestionStepError(0)).toBe('Cần có ít nhất một câu hỏi trước khi kiểm tra.')
    expect(getQuestionStepError(1)).toBe('')
  })
})
