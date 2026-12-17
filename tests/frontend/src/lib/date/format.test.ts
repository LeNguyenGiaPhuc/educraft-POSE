import { describe, expect, it } from 'vitest'
import { formatVietnamDate, formatVietnamDateTime, formatVietnamTime } from '../../../../../frontend/src/lib/date/format'

describe('Vietnamese display dates', () => {
  it('keeps the Vietnam calendar day across a UTC midnight boundary', () => {
    const value = '2026-11-29T17:30:00.000Z'
    expect(formatVietnamDate(value)).toContain('30/11/2026')
    expect(formatVietnamDateTime(value)).toContain('30/11/2026')
    expect(formatVietnamTime(value)).toContain('00:30')
  })

  it('returns a visible placeholder for missing or invalid timestamps', () => {
    expect(formatVietnamDate('2026-03-05T08:00:00.000Z')).toBe('05/03/2026')
    expect(formatVietnamDate(null)).toBe('—')
    expect(formatVietnamDateTime('invalid')).toBe('—')
  })
})
