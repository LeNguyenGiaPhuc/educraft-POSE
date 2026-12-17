import { describe, expect, it } from 'vitest'
import { studentCalendarDay } from '../../../../../../frontend/src/features/student/calendar/calendarDay'

describe('studentCalendarDay', () => {
  it('places events on their Vietnam calendar day', () => {
    expect(studentCalendarDay('2026-11-29T17:00:00.000Z')).toBe('2026-11-30')
    expect(studentCalendarDay('2026-11-30T18:00:00.000Z')).toBe('2026-12-01')
  })
})
