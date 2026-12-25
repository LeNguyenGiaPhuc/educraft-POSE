import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { NotebookResultDetail } from '../../../../../../frontend/src/features/teacher/submissions/SubmissionsPage'
import type { TeacherNotebookResult } from '../../../../../../frontend/src/lib/api/teacher/results'

const result = {
  id: 'one', activity: { title: 'Vở' }, student: { fullName: 'An' },
  period: { periodNo: 1 }, submittedAt: '2026-12-20T08:00:00Z',
  files: [{ id: 'image', sortOrder: 1 }], processingStatus: 'PROCESSED', status: 'CURRENT',
  criteria: [{ id: 'a', orderIndex: 0, content: 'Ghi đủ ý' }],
  feedback: [{ criterion: { id: 'a' }, status: 'RECORDED', note: 'Đủ ý', evidence: 'Trang 1' }],
  ocrText: 'Bản chép', assessment: null,
} as unknown as TeacherNotebookResult

describe('teacher notebook results', () => {
  it('renders the image, transcript and AI feedback without a confirmation step', () => {
    const html = renderToStaticMarkup(<NotebookResultDetail result={result} readOnly={false} onRetry={() => {}} />)
    expect(html).toContain('Ảnh 1')
    expect(html).toContain('Bản chép')
    expect(html).toContain('Trang 1')
    expect(html).not.toContain('Chốt kết quả')
  })

  it('allows retry during an open period but not for archived classes', () => {
    const failed = { ...result, processingStatus: 'FAILED', feedback: null }
    const view = (readOnly: boolean) => renderToStaticMarkup(
      <NotebookResultDetail result={failed} readOnly={readOnly} onRetry={() => {}} />
    )
    expect(view(false)).toContain('Phân tích lại')
    expect(view(true)).not.toContain('Phân tích lại')
  })
})
