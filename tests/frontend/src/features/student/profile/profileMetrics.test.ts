import { expect, it } from 'vitest'
import { countPointsByStream } from '../../../../../../frontend/src/features/student/profile/profileHelpers'

it('counts graded work only for the subject shown by the filter', () => {
  const points = [
    { classroom_subject_id: 'history-1', stream: 'ASSIGNED' as const },
    { classroom_subject_id: 'history-1', stream: 'SELF_PRACTICE' as const },
    { classroom_subject_id: 'math-1', stream: 'ASSIGNED' as const },
  ]

  expect(countPointsByStream(points, new Set(['history-1']))).toEqual({ assigned: 1, selfPractice: 1 })
})
