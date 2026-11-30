import { apiRequest } from '../client'

export type WrittenDraftStatus = 'PENDING' | 'PROCESSING' | 'PROCESSED' | 'FAILED'

export type WrittenSubmissionReview = {
  id: string
  gradingStatus: 'PENDING' | 'PROCESSING' | 'GRADED' | 'FAILED'
  gradingVersion: number
  teacherComment: string
  totalScore: number | null
  student: { id: string; fullName: string; username: string }
  answers: Array<{
    id: string
    answer: string
    earnedPoints: number | null
    feedback: string
    question: { id: string; prompt: string; maxPoints: number }
  }>
  aiDraft: null | {
    status: WrittenDraftStatus
    gradingVersion: number
    suggestions: Array<{
      answerId: string
      status: 'READY' | 'MANUAL_REQUIRED'
      suggestedPoints: number | null
      feedback: string
      evidence: string
    }>
  }
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {}
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function number(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export function mapWrittenSubmissionReview(value: unknown): WrittenSubmissionReview {
  const raw = record(value)
  const student = record(raw.student)
  const draft = raw.aiDraft ? record(raw.aiDraft) : null
  return {
    id: text(raw.id),
    gradingStatus: text(raw.grading_status) as WrittenSubmissionReview['gradingStatus'],
    gradingVersion: number(raw.grading_version) ?? 0,
    teacherComment: text(raw.teacher_comment),
    totalScore: number(raw.total_score),
    student: {
      id: text(student.id), fullName: text(student.full_name), username: text(student.username),
    },
    answers: Array.isArray(raw.answers) ? raw.answers.map((item) => {
      const answer = record(item)
      const question = record(answer.question)
      return {
        id: text(answer.id), answer: text(answer.answer),
        earnedPoints: number(answer.earned_points), feedback: text(answer.explanation),
        question: {
          id: text(question.id), prompt: text(question.prompt),
          maxPoints: number(question.max_points) ?? 0,
        },
      }
    }) : [],
    aiDraft: draft ? {
      status: text(draft.status) as WrittenDraftStatus,
      gradingVersion: number(draft.grading_version) ?? 0,
      suggestions: Array.isArray(draft.suggestions) ? draft.suggestions.map((item) => {
        const suggestion = record(item)
        return {
          answerId: text(suggestion.answer_id),
          status: text(suggestion.status) as 'READY' | 'MANUAL_REQUIRED',
          suggestedPoints: number(suggestion.suggested_points),
          feedback: text(suggestion.feedback), evidence: text(suggestion.evidence),
        }
      }) : [],
    } : null,
  }
}

export const teacherWrittenGradingApi = {
  async getReview(submissionId: string) {
    const response = await apiRequest<unknown>(
      `/teacher/exercise-submissions/${encodeURIComponent(submissionId)}/review`,
    )
    return mapWrittenSubmissionReview(response.data)
  },

  async retry(submissionId: string) {
    return apiRequest<unknown>(
      `/teacher/exercise-submissions/${encodeURIComponent(submissionId)}/analysis/retry`,
      { method: 'POST' },
    )
  },

  async finalize(submissionId: string, input: {
    answers: Array<{ answerId: string; earnedPoints: number; feedback: string }>
    teacherComment?: string
  }) {
    return apiRequest<unknown>(
      `/teacher/exercise-submissions/${encodeURIComponent(submissionId)}/finalize`,
      { method: 'POST', body: input },
    )
  },
}
