import { describe, expect, it } from 'vitest'
import {
  buildWrittenReviewDraft,
  canRetryWrittenAnalysis,
  shouldApplyWrittenReviewDraft,
  shouldPollWrittenReview,
} from '../../../../../../frontend/src/features/teacher/submissions/writtenReviewState'
import type { WrittenSubmissionReview } from '../../../../../../frontend/src/lib/api/teacher/writtenGrading'

const review: WrittenSubmissionReview = {
  id: 'submission-1', gradingStatus: 'PENDING', gradingVersion: 1,
  teacherComment: '', totalScore: null,
  student: { id: 'student-1', fullName: 'Học sinh', username: 'student' },
  answers: [{
    id: 'answer-1', answer: 'Bài làm', earnedPoints: null, feedback: '',
    question: { id: 'question-1', prompt: 'Câu hỏi', maxPoints: 4 },
  }],
  aiDraft: {
    status: 'PROCESSED', gradingVersion: 1,
    suggestions: [{
      answerId: 'answer-1', status: 'READY', suggestedPoints: 3,
      feedback: 'Tốt', evidence: 'Đúng ý',
    }],
  },
}

describe('written submission review state', () => {
  it('prefills editable points and feedback from the AI draft', () => {
    expect(buildWrittenReviewDraft(review)).toEqual({
      'answer-1': { earnedPoints: 3, feedback: 'Tốt' },
    })
  })

  it('keeps manual-required answers editable without inventing points', () => {
    expect(buildWrittenReviewDraft({
      ...review,
      aiDraft: { ...review.aiDraft!, suggestions: [{
        answerId: 'answer-1', status: 'MANUAL_REQUIRED', suggestedPoints: null,
        feedback: 'MISSING_SOURCE', evidence: '',
      }] },
    })).toEqual({ 'answer-1': { earnedPoints: 0, feedback: '' } })
  })

  it('polls only pending work and offers retry only after failure', () => {
    expect(shouldPollWrittenReview({ ...review, aiDraft: { ...review.aiDraft!, status: 'PENDING' } })).toBe(true)
    expect(shouldPollWrittenReview({ ...review, aiDraft: null })).toBe(true)
    expect(shouldPollWrittenReview(review)).toBe(false)
    expect(canRetryWrittenAnalysis({ ...review, aiDraft: { ...review.aiDraft!, status: 'FAILED' } })).toBe(true)
    expect(canRetryWrittenAnalysis(review)).toBe(false)
  })

  it('applies a completed AI draft automatically unless the teacher already edited it', () => {
    expect(shouldApplyWrittenReviewDraft(review, true, false)).toBe(true)
    expect(shouldApplyWrittenReviewDraft(review, true, true)).toBe(false)
    expect(shouldApplyWrittenReviewDraft(
      { ...review, aiDraft: { ...review.aiDraft!, status: 'PROCESSING' } },
      true,
      false,
    )).toBe(false)
    expect(shouldApplyWrittenReviewDraft(review, false, true)).toBe(true)
  })
})
