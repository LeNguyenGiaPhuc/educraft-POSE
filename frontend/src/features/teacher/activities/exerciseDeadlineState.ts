/**
 * Validates the value produced by a datetime-local input before an exercise is
 * published or reopened. Drafts may still be saved without a deadline; this
 * helper is intentionally scoped to the publish/reopen boundary.
 */
export function validateExerciseDeadlineForPublish(localValue: string, now = new Date()): string | null {
  if (!localValue.trim()) return 'Hạn nộp là bắt buộc khi công bố hoạt động.'

  const deadline = new Date(localValue)
  if (Number.isNaN(deadline.getTime())) return 'Hạn nộp phải là thời điểm hợp lệ.'
  if (deadline.getTime() <= now.getTime()) return 'Hạn nộp phải nằm trong tương lai.'
  return null
}

export function exercisePublishBlockMessage(localValue: string, now = new Date()): string | null {
  const reason = validateExerciseDeadlineForPublish(localValue, now)
  return reason ? `Không thể công bố hoạt động: ${reason}` : null
}
