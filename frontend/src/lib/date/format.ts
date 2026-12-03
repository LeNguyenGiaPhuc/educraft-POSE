const timeZone = 'Asia/Ho_Chi_Minh'

const dayKeyFormatter = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone })

export function vietnamDateKey(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value
  if (!Number.isFinite(date.getTime())) return ''
  return dayKeyFormatter.format(date)
}

const dateFormatter = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone,
})
const dateTimeFormatter = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', timeZone,
})
const timeFormatter = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit', minute: '2-digit', timeZone,
})
const longDateTimeFormatter = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'long', timeStyle: 'short', timeZone,
})
const weekdayDateTimeFormatter = new Intl.DateTimeFormat('vi-VN', {
  weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', timeZone,
})

function formatDate(value: string | Date | null | undefined, formatter: Intl.DateTimeFormat): string {
  if (!value) return '—'
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return '—'
  return formatter.format(date)
}

export function formatVietnamDate(value: string | Date | null | undefined): string {
  return formatDate(value, dateFormatter)
}

export function formatVietnamDateTime(value: string | Date | null | undefined): string {
  return formatDate(value, dateTimeFormatter)
}

export function formatVietnamTime(value: string | Date | null | undefined): string {
  return formatDate(value, timeFormatter)
}

export function formatVietnamLongDateTime(value: string | Date | null | undefined): string {
  return formatDate(value, longDateTimeFormatter)
}

export function formatVietnamWeekdayDateTime(value: string | Date | null | undefined): string {
  return formatDate(value, weekdayDateTimeFormatter)
}
