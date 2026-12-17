import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ClassroomCreateDialog } from '../../../../../../frontend/src/features/admin/classrooms/ClassroomCreateDialog'

describe('ClassroomCreateDialog', () => {
  it('allows the admin to include an Excel roster in the atomic create flow', () => {
    const markup = renderToStaticMarkup(
      <ClassroomCreateDialog
        draft={{ name: '11A3', gradeLevel: 11, academicYear: '2026–2027' }}
        enableExcel={false}
        excelFileName=""
        excelPassword=""
        excelRows={[]}
        excelIssues={[]}
        excelError=""
        isReadingFile={false}
        formErrors={[]}
        isSaving={false}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        onDraftChange={vi.fn()}
        onPasswordChange={vi.fn()}
        onEnableExcelChange={vi.fn()}
        onFileUpload={vi.fn()}
        onRemoveFile={vi.fn()}
        onDownloadTemplate={vi.fn()}
      />
    )

    expect(markup).toContain('Nhập danh sách học sinh bằng Excel cùng lúc')
    expect(markup).toContain('role="dialog"')
    expect(markup).toContain('aria-modal="true"')
    expect(markup).not.toContain('disabled=""')
  })

  it('surfaces form errors in an alert region and displays row validation issues when Excel is enabled', () => {
    const markup = renderToStaticMarkup(
      <ClassroomCreateDialog
        draft={{ name: '', gradeLevel: 10, academicYear: '2026–2027' }}
        enableExcel
        excelFileName="broken-roster.xlsx"
        excelPassword=""
        excelRows={[{ line: 2, fullName: 'Nguyễn Văn A', username: '', contact: '0901234567' }]}
        excelIssues={[{ line: 2, field: 'username', message: 'Thiếu tên đăng nhập.' }]}
        excelError=""
        isReadingFile={false}
        formErrors={['Cần nhập tên lớp.']}
        isSaving={false}
        onClose={vi.fn()}
        onSubmit={vi.fn()}
        onDraftChange={vi.fn()}
        onPasswordChange={vi.fn()}
        onEnableExcelChange={vi.fn()}
        onFileUpload={vi.fn()}
        onRemoveFile={vi.fn()}
        onDownloadTemplate={vi.fn()}
      />
    )

    expect(markup).toContain('role="alert"')
    expect(markup).toContain('Cần nhập tên lớp.')
    expect(markup).toContain('Dòng 2')
    expect(markup).toContain('Thiếu tên đăng nhập.')
    expect(markup).toContain('broken-roster.xlsx')
  })
})
