import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { AdminSubject } from '../../../../../../frontend/src/lib/api/admin'
import { SubjectStatusDialog } from '../../../../../../frontend/src/features/admin/subjects/SubjectStatusDialog'

const activeSubject: AdminSubject = {
  id: 'history-id',
  name: 'Lịch sử',
  isActive: true,
  teacherCount: 2,
  classroomCount: 3,
}

describe('SubjectStatusDialog', () => {
  it('explains deactivation impact and renders confirm actions in Vietnamese', () => {
    const html = renderToStaticMarkup(
      <SubjectStatusDialog subject={activeSubject} busy={false} onClose={vi.fn()} onConfirm={vi.fn()} />
    )

    expect(html).toContain('<dialog')
    expect(html).toContain('Ngừng áp dụng môn học')
    expect(html).toContain('Lịch sử')
    expect(html).toContain('3')
  })

  it('adapts copy when re-activating an inactive subject', () => {
    const html = renderToStaticMarkup(
      <SubjectStatusDialog
        subject={{ ...activeSubject, isActive: false }}
        busy={false}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />
    )

    expect(html).toContain('Áp dụng lại môn học')
    expect(html).toContain('Áp dụng lại')
  })
})
