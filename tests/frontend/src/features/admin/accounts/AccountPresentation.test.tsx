import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AccountsTable } from '../../../../../../frontend/src/features/admin/accounts/AccountsTable'
import { AccountFormDialog } from '../../../../../../frontend/src/features/admin/accounts/AccountFormDialog'
import type { AdminAccount } from '../../../../../../frontend/src/lib/api/admin'

const teacher: AdminAccount = {
  id: 'teacher-id', username: 'minhanh', fullName: 'Nguyễn Minh Anh', role: 'TEACHER', status: 'INACTIVE',
  contact: 'minhanh@example.com', classroomId: null, classroomName: null, mustChangePassword: false,
  passwordChangedAt: null, createdAt: '2026-11-16T00:00:00.000Z',
}

describe('Admin account presentation', () => {
  it('uses the same inactive status wording as the filter and names the selected row', () => {
    const markup = renderToStaticMarkup(<AccountsTable accounts={[teacher]} selectedId={teacher.id} isLoading={false} onSelect={() => undefined} />)
    expect(markup).toContain('Ngừng hoạt động')
    expect(markup).toContain('aria-pressed="true"')
    expect(markup).toContain('Giáo viên')
  })

  it('keeps field errors visible beside the account form', () => {
    const markup = renderToStaticMarkup(<AccountFormDialog
      mode="create" accountName="" draft={{ role: 'TEACHER', fullName: '', username: '', contact: '', qualification: '', specializedSubjectId: '' }}
      password="" subjects={[]} errors={['Họ và tên không được để trống.']} isSaving={false}
      onClose={() => undefined} onSubmit={() => undefined} onDraftChange={() => undefined}
      onPasswordChange={() => undefined} onClearErrors={() => undefined}
    />)
    expect(markup).toContain('Họ và tên không được để trống.')
    expect(markup).toContain('role="alert"')
    expect(markup).toContain('Môn học chuyên môn')
    expect(markup).toContain('Giáo viên')
  })
})
