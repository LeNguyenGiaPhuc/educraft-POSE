import { describe, expect, it } from 'vitest'
import { effectiveDeadlineState } from '../../../../../../frontend/src/features/teacher/activities/effectiveDeadlineState'

const now = new Date('2026-11-29T12:00:00.000Z')

describe('effectiveDeadlineState', () => {
  it('keeps a future published activity open', () => {
    expect(effectiveDeadlineState('PUBLISHED', '2026-11-29T12:01:00.000Z', now)).toBe('OPEN')
  })

  it('treats a published activity at or after its deadline as effectively closed', () => {
    expect(effectiveDeadlineState('PUBLISHED', '2026-11-29T12:00:00.000Z', now)).toBe('EFFECTIVELY_CLOSED')
  })

  it('keeps persisted closed state distinct', () => {
    expect(effectiveDeadlineState('CLOSED', null, now)).toBe('CLOSED')
  })
})
