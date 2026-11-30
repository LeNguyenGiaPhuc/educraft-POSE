export function canEditActivityContent(submittedCount: number): boolean {
  return submittedCount === 0
}

export function canDeleteActivity(submittedCount: number): boolean {
  return submittedCount === 0
}

export function getActivitySubmissionCount(
  activityId: string,
  assignedList: Array<{ id: string; submitted: number }>,
): number {
  return assignedList.find((item) => item.id === activityId)?.submitted ?? 0
}

export function getWrittenAiEligibilityWarnings(
  questions: Array<{
    markingCriteria?: string | null
    citations?: Array<{ segmentId: string }> | null
  }>,
): string[] {
  const warnings: string[] = []
  questions.forEach((question, index) => {
    const missingCriteria = !question.markingCriteria?.trim()
    const missingSource = !question.citations?.length
    if (!missingCriteria && !missingSource) return

    if (missingCriteria && missingSource) {
      warnings.push(`Câu ${index + 1} thiếu tiêu chí chấm và nguồn học liệu hợp lệ.`)
    } else if (missingCriteria) {
      warnings.push(`Câu ${index + 1} thiếu tiêu chí chấm.`)
    } else {
      warnings.push(`Câu ${index + 1} chưa có nguồn học liệu hợp lệ.`)
    }
  })
  return warnings
}

export const difficultyLabels: Record<'BASIC' | 'INTERMEDIATE' | 'ADVANCED', string> = {
  BASIC: 'Cơ bản',
  INTERMEDIATE: 'Trung bình',
  ADVANCED: 'Nâng cao',
}
