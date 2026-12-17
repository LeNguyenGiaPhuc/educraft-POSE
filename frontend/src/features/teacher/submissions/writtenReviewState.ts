import type { WrittenSubmissionReview } from '../../../lib/api/teacher/writtenGrading'

export function buildWrittenReviewDraft(review: WrittenSubmissionReview) {
  return Object.fromEntries(review.answers.map((answer) => {
    const suggestion = review.aiDraft?.suggestions.find((item) => item.answerId === answer.id)
    return [answer.id, {
      earnedPoints: answer.earnedPoints ?? suggestion?.suggestedPoints ?? 0,
      feedback: answer.feedback || (suggestion?.status === 'READY' ? suggestion.feedback : ''),
    }]
  }))
}

export function canRetryWrittenAnalysis(review: WrittenSubmissionReview): boolean {
  return review.gradingStatus !== 'GRADED' && review.aiDraft?.status === 'FAILED'
}

export function shouldPollWrittenReview(review: WrittenSubmissionReview): boolean {
  if (review.gradingStatus === 'GRADED') return false
  if (!review.aiDraft) {
    return review.gradingStatus === 'PENDING' || review.gradingStatus === 'PROCESSING'
  }
  return review.aiDraft.status === 'PENDING' || review.aiDraft.status === 'PROCESSING'
}

export function shouldApplyWrittenReviewDraft(
  review: WrittenSubmissionReview,
  preserveDraft: boolean,
  hasLocalEdits: boolean,
): boolean {
  if (!preserveDraft) return true
  return !hasLocalEdits && review.aiDraft?.status === 'PROCESSED'
}
