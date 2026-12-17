import { describe, expect, it } from 'vitest'
import {
  buildTeacherReviewDraft,
  getNotebookSelection,
  hasOpenNotebookPeriod,
  isCurrentReviewRequest,
  submissionStatusLabel,
} from '../../../../../../frontend/src/features/teacher/activities/notebookReviewState'

const periods = [
  { id: 'period-1' },
  { id: 'period-2' },
] as any

describe('getNotebookSelection', () => {
  it('keeps the preferred period and clears the submission', () => {
    expect(getNotebookSelection(periods, 'period-2')).toEqual({
      periodId: 'period-2',
      submissionId: '',
    })
  })

  it('uses the first period when the preferred period no longer exists', () => {
    expect(getNotebookSelection(periods, 'removed-period')).toEqual({
      periodId: 'period-1',
      submissionId: '',
    })
  })

  it('returns empty selection when there are no periods', () => {
    expect(getNotebookSelection([], 'period-1')).toEqual({
      periodId: '',
      submissionId: '',
    })
  })
})

describe('notebook review integrity', () => {
  const review = {
    criteria: [{ id: 'criterion-1' }, { id: 'criterion-2' }],
    assessment: null,
    aiDraft: {
      suggestions: [
        { criterionId: 'criterion-1', status: 'RECORDED', note: 'AI nhận thấy nội dung này.' },
      ],
    },
  } as any

  it('prefills editable criterion status and note from AI suggestions', () => {
    expect(buildTeacherReviewDraft(review)).toEqual({
      comment: '',
      results: {
        'criterion-1': { status: 'RECORDED', note: 'AI nhận thấy nội dung này.' },
        'criterion-2': { status: 'UNDETERMINED', note: '' },
      },
    })
  })

  it('fills a late AI suggestion without overwriting criteria edited by the teacher', () => {
    const draft = {
      comment: 'Nhận xét giáo viên chưa lưu',
      results: {
        'criterion-1': { status: 'NEEDS_SUPPLEMENTATION' as const, note: 'Cần bổ sung ngày tháng.' },
        'criterion-2': { status: 'UNDETERMINED' as const, note: '' },
      },
    }
    const refreshedReview = {
      ...review,
      aiDraft: {
        suggestions: [
          { criterionId: 'criterion-1', status: 'RECORDED', note: 'AI ghi chú khác.' },
          { criterionId: 'criterion-2', status: 'RECORDED', note: 'AI đã kiểm tra tiêu chí 2.' },
        ],
      },
    }

    expect(buildTeacherReviewDraft(refreshedReview, draft, new Set(['criterion-1']))).toEqual({
      comment: 'Nhận xét giáo viên chưa lưu',
      results: {
        'criterion-1': { status: 'NEEDS_SUPPLEMENTATION', note: 'Cần bổ sung ngày tháng.' },
        'criterion-2': { status: 'RECORDED', note: 'AI đã kiểm tra tiêu chí 2.' },
      },
    })
  })

  it('uses a saved assessment as the official review state', () => {
    const saved = {
      ...review,
      assessment: {
        teacherComment: 'Đã kiểm tra',
        results: [{ criterionId: 'criterion-1', status: 'NEEDS_SUPPLEMENTATION', note: 'Giáo viên đã sửa' }],
      },
    }

    expect(buildTeacherReviewDraft(saved)).toEqual({
      comment: 'Đã kiểm tra',
      results: {
        'criterion-1': { status: 'NEEDS_SUPPLEMENTATION', note: 'Giáo viên đã sửa' },
        'criterion-2': { status: 'UNDETERMINED', note: '' },
      },
    })
  })

  it('allows only one open submission period and translates exact statuses', () => {
    expect(hasOpenNotebookPeriod([{ closedAt: null }, { closedAt: '2026-11-26T00:00:00Z' }])).toBe(true)
    expect(hasOpenNotebookPeriod([{ closedAt: '2026-11-26T00:00:00Z' }])).toBe(false)
    expect(submissionStatusLabel('CURRENT')).toBe('Đang nộp')
    expect(submissionStatusLabel('LOCKED')).toBe('Đã khóa')
    expect(submissionStatusLabel('FINALIZED')).toBe('Đã chốt')
  })

  it('rejects an async response that belongs to an older review target', () => {
    expect(isCurrentReviewRequest({ requestId: 4, submissionId: 'submission-b' }, 3, 'submission-a')).toBe(false)
    expect(isCurrentReviewRequest({ requestId: 4, submissionId: 'submission-b' }, 4, 'submission-a')).toBe(false)
    expect(isCurrentReviewRequest({ requestId: 4, submissionId: 'submission-b' }, 4, 'submission-b')).toBe(true)
  })
})
