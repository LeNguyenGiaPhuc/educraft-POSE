import { describe, expect, it } from 'vitest'
import { calendarEventActions } from '../../../../../../frontend/src/features/teacher/schedule/calendarEventType'

describe('teacher calendar event actions', () => {
  it('keeps generated events and archived classes read-only', () => {
    expect(calendarEventActions({ sourceKey: 'notebook:1', publishedAt: '2026-11-30T08:00:00Z' }, false)).toEqual({ canPublish: false, canEdit: false, canDelete: false, label: 'Tự động đồng bộ' })
    expect(calendarEventActions({ sourceKey: null, publishedAt: null }, true)).toEqual({ canPublish: false, canEdit: false, canDelete: false, label: 'Lớp đã lưu trữ' })
  })

  it('retains publish, edit and delete for a teacher draft, and edit/delete after publication', () => {
    expect(calendarEventActions({ sourceKey: null, publishedAt: null }, false)).toEqual({ canPublish: true, canEdit: true, canDelete: true, label: 'Bản nháp' })
    expect(calendarEventActions({ sourceKey: null, publishedAt: '2026-11-30T08:00:00Z' }, false)).toEqual({ canPublish: false, canEdit: true, canDelete: true, label: 'Đã công bố' })
  })
})
