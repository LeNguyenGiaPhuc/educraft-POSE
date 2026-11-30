import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { AdminSubject } from '../../../../../../frontend/src/lib/api/admin'
import { SubjectsTable } from '../../../../../../frontend/src/features/admin/subjects/SubjectsTable'

const subjects: AdminSubject[] = [
  { id: 'history', name: 'Lịch sử', isActive: true, teacherCount: 1, classroomCount: 2 },
  { id: 'biology', name: 'Sinh học', isActive: false, teacherCount: 0, classroomCount: 0 },
]

describe('SubjectsTable catalog presentation', () => {
  it('shows global scope, each subject status and its own classroom count', () => {
    const markup = renderToStaticMarkup(
      <SubjectsTable subjects={subjects} teachers={[]} isLoading={false} loadError="" searchTerm="" statusSavingId={null} onClearSearch={() => undefined} onEdit={() => undefined} onToggleStatus={() => undefined} />
    )

    expect(markup).toContain('Danh mục toàn trường')
    expect(markup).toContain('2 lớp liên kết')
    expect(markup).toContain('Đang áp dụng')
    expect(markup).toContain('Ngừng áp dụng')
    expect(markup).not.toContain('8 lớp đang học')
  })

  it('keeps a long subject name visible and distinguishes an empty catalog from empty search results', () => {
    const longName = 'Giáo dục kinh tế và pháp luật nâng cao dành cho học sinh trung học phổ thông'
    const common = { teachers: [], isLoading: false, loadError: '', statusSavingId: null, onClearSearch: () => undefined, onEdit: () => undefined, onToggleStatus: () => undefined }
    const populated = renderToStaticMarkup(<SubjectsTable {...common} subjects={[{ ...subjects[0], name: longName }]} searchTerm="" />)
    const empty = renderToStaticMarkup(<SubjectsTable {...common} subjects={[]} searchTerm="" />)
    const noMatch = renderToStaticMarkup(<SubjectsTable {...common} subjects={[]} searchTerm="toán" />)

    expect(populated).toContain(longName)
    expect(empty).toContain('Chưa có môn học nào')
    expect(noMatch).toContain('Không tìm thấy môn học phù hợp')
    expect(noMatch).toContain('Xóa tìm kiếm')
  })
})
