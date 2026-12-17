import { AlertCircle, BookOpen, Pencil, Power, PowerOff } from 'lucide-react'
import type { AdminAccount, AdminSubject } from '../../../lib/api/admin'

type Props = {
  subjects: AdminSubject[]
  teachers: AdminAccount[]
  isLoading: boolean
  loadError: string
  searchTerm: string
  statusSavingId: string | null
  onClearSearch: () => void
  onEdit: (subject: AdminSubject) => void
  onToggleStatus: (subject: AdminSubject) => void
}

export function SubjectsTable({ subjects, teachers, isLoading, loadError, searchTerm, statusSavingId, onClearSearch, onEdit, onToggleStatus }: Props) {
  return (
    <section className="sbj-table-card" aria-label="Danh mục môn học toàn trường">
      <div className="sbj-table-header">
        <div>
          <h2>Danh mục toàn trường</h2>
          <p>Giáo viên phụ trách từng lớp được phân công trong chi tiết lớp học.</p>
        </div>
        <span className="sbj-table-count-badge">{subjects.length} môn</span>
      </div>
      {isLoading ? (
        <div className="sbj-empty-state" role="status"><BookOpen size={28} /><h3>Đang tải danh mục môn học...</h3></div>
      ) : loadError ? (
        <div className="sbj-empty-state" role="alert"><AlertCircle size={28} /><h3>Không thể tải danh mục môn học</h3><p>{loadError}</p></div>
      ) : subjects.length === 0 ? (
        <div className="sbj-empty-state">
          <div className="sbj-empty-icon"><BookOpen size={28} /></div>
          <h3>{searchTerm ? 'Không tìm thấy môn học phù hợp' : 'Chưa có môn học nào'}</h3>
          <p>{searchTerm ? `Không có môn học nào khớp với “${searchTerm}”.` : 'Thêm môn học đầu tiên vào danh mục chung để bắt đầu.'}</p>
          {searchTerm && <button type="button" className="sbj-btn-secondary" onClick={onClearSearch}>Xóa tìm kiếm</button>}
        </div>
      ) : (
        <div className="sbj-table-responsive">
          <table className="sbj-table">
            <thead><tr><th>Môn học</th><th>Giáo viên chuyên môn</th><th>Lớp liên kết</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
            <tbody>
              {subjects.map((subject) => {
                const eligible = teachers.filter((teacher) => teacher.specializedSubjectId === subject.id)
                return (
                  <tr key={subject.id}>
                    <td data-label="Môn học"><div className="sbj-subject-cell"><span className="sbj-subject-icon" aria-hidden="true"><BookOpen size={19} /></span><strong className="sbj-subject-name">{subject.name}</strong></div></td>
                    <td data-label="Giáo viên chuyên môn">{subject.teacherCount > 0 ? <div className="sbj-teacher-tags">{eligible.map((teacher) => <span key={teacher.id} className="sbj-teacher-tag" title={teacher.qualification || 'Giáo viên'}>{teacher.fullName}</span>)}{subject.teacherCount > eligible.length && <span className="sbj-teacher-tag">{subject.teacherCount - eligible.length} giáo viên khác</span>}</div> : <span className="sbj-no-teachers-badge">Chưa có giáo viên</span>}</td>
                    <td data-label="Lớp liên kết"><span className="sbj-class-count">{subject.classroomCount} lớp liên kết</span></td>
                    <td data-label="Trạng thái"><span className={`sbj-status-badge ${subject.isActive ? 'is-active' : 'is-inactive'}`}>{subject.isActive ? 'Đang áp dụng' : 'Ngừng áp dụng'}</span></td>
                    <td data-label="Thao tác"><div className="sbj-row-actions"><button type="button" className="sbj-row-action" onClick={() => onEdit(subject)} aria-label={`Sửa môn ${subject.name}`}><Pencil size={16} /> Sửa</button><button type="button" className="sbj-row-action sbj-row-action-muted" onClick={() => onToggleStatus(subject)} disabled={statusSavingId === subject.id} aria-label={`${subject.isActive ? 'Tắt' : 'Bật'} môn ${subject.name}`}>{subject.isActive ? <PowerOff size={16} /> : <Power size={16} />}{statusSavingId === subject.id ? 'Đang lưu...' : subject.isActive ? 'Tắt' : 'Bật'}</button></div></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
