const vietnamDayFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function studentCalendarDay(value: string): string {
  const parts = vietnamDayFormatter.formatToParts(new Date(value))
  const year = parts.find((part) => part.type === 'year')?.value
  const month = parts.find((part) => part.type === 'month')?.value
  const day = parts.find((part) => part.type === 'day')?.value
  return `${year}-${month}-${day}`
}

export function formatCalendarEventType(eventType: string): string {
  const normalized = eventType.trim().toUpperCase()
  switch (normalized) {
    case 'LESSON':
      return 'Bài học'
    case 'EXERCISE':
    case 'ACTIVITY':
      return 'Bài tập'
    case 'NOTEBOOK_CHECK':
      return 'Kiểm tra vở'
    case 'DEADLINE':
      return 'Hạn nộp'
    case 'EXAM':
      return 'Kiểm tra'
    default:
      return 'Sự kiện lớp'
  }
}
