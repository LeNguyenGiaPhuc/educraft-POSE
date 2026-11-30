const eventTypeLabels: Record<string, string> = {
  LESSON: 'Bài học',
  ACTIVITY: 'Hoạt động',
  NOTEBOOK_CHECK: 'Kiểm tra vở',
  QUIZ: 'Quiz',
  WRITTEN: 'Tự luận',
}

export function eventTypeLabel(value: string): string {
  return eventTypeLabels[value] ?? (value || 'Bài học')
}

export function eventTypeForApi(value: string, originalValue: string): string {
  const original = originalValue.trim() || 'LESSON'
  const displayValue = value.trim()

  if (displayValue === eventTypeLabel(original)) return original
  if (!displayValue) return 'LESSON'

  for (const [code, label] of Object.entries(eventTypeLabels)) {
    if (displayValue === label) return code
  }

  return displayValue
}

export function calendarEventActions(event: { sourceKey: string | null; publishedAt: string | null }, archived: boolean) {
  if (event.sourceKey) return { canPublish: false, canEdit: false, canDelete: false, label: 'Tự động đồng bộ' }
  if (archived) return { canPublish: false, canEdit: false, canDelete: false, label: 'Lớp đã lưu trữ' }
  return {
    canPublish: !event.publishedAt,
    canEdit: true,
    canDelete: true,
    label: event.publishedAt ? 'Đã công bố' : 'Bản nháp',
  }
}
