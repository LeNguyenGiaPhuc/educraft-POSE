import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AccountPreviewDialog } from '../../../../../../frontend/src/features/admin/accounts/AccountPreviewDialog'

describe('AccountPreviewDialog', () => {
  it('shows the account details and never renders the password value', () => {
    const markup = renderToStaticMarkup(
      <AccountPreviewDialog
        draft={{
          role: 'TEACHER',
          fullName: 'Cô Minh Anh',
          username: 'minhanh',
          contact: 'minhanh@example.com',
          qualification: 'Cử nhân Sư phạm',
          specializedSubjectId: 'history-id',
        }}
        password="super-secret"
        subjectName="Lịch sử"
        isSaving={false}
        onBack={() => undefined}
        onConfirm={async () => undefined}
      />
    )

    expect(markup).toContain('Xác nhận tạo tài khoản')
    expect(markup).toContain('Cô Minh Anh')
    expect(markup).toContain('minhanh')
    expect(markup).toContain('Lịch sử')
    expect(markup).toContain('Đã nhập')
    expect(markup).not.toContain('super-secret')
  })

  it('names the role and requires an explicit final confirmation', () => {
    const markup = renderToStaticMarkup(
      <AccountPreviewDialog
        draft={{ role: 'STUDENT', fullName: 'Nguyễn Minh Anh', username: 'minhanh', contact: 'minhanh@example.com', qualification: '', specializedSubjectId: '' }}
        password="private-value"
        isSaving={false}
        onBack={() => undefined}
        onConfirm={() => undefined}
      />,
    )
    expect(markup).toContain('Học sinh')
    expect(markup).toContain('Kiểm tra thông tin trước khi tạo')
    expect(markup).toContain('Quay lại chỉnh sửa')
    expect(markup).toContain('Xác nhận tạo tài khoản')
    expect(markup).not.toContain('private-value')
  })
})
