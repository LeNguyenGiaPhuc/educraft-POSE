import { AlertCircle, ArrowRight, RotateCcw, School } from 'lucide-react'
import type { AdminClassroomSummary } from '../../../lib/api/admin'

type Props = {
  classrooms: AdminClassroomSummary[]
  isLoading: boolean
  loadError: string
  onRetry: () => void
  onResetFilters: () => void
  onSelect: (classroomId: string) => void
}

function progressClass(isComplete: boolean, assigned: number): string {
  if (isComplete) return 'is-complete'
  if (assigned > 0) return 'is-partial'
  return ''
}

export function ClassroomsTable({
  classrooms,
  isLoading,
  loadError,
  onRetry,
  onResetFilters,
  onSelect,
}: Props) {
  return (
    <div className="cls-card-wrapper">
      {isLoading ? (
        <div className="cls-empty-box">
          <p>Đang tải danh sách lớp học...</p>
        </div>
      ) : loadError ? (
        <div className="cls-empty-box" role="alert">
          <div className="cls-empty-icon is-danger" aria-hidden="true">
            <AlertCircle size={28} />
          </div>
          <strong>Không thể tải danh sách lớp học</strong>
          <p>{loadError}</p>
          <button type="button" className="cls-btn-detail" onClick={onRetry}>
            <RotateCcw size={15} /> Thử lại
          </button>
        </div>
      ) : classrooms.length === 0 ? (
        <div className="cls-empty-box">
          <div className="cls-empty-icon" aria-hidden="true">
            <School size={28} />
          </div>
          <strong>Không có lớp học phù hợp</strong>
          <p>Hãy thử thay đổi từ khóa tìm kiếm hoặc điều chỉnh các bộ lọc khối và trạng thái.</p>
          <button type="button" className="cls-btn-detail" onClick={onResetFilters}>
            <RotateCcw size={15} /> Đặt lại bộ lọc
          </button>
        </div>
      ) : (
        <table className="cls-table">
          <thead>
            <tr>
              <th>Tên lớp</th>
              <th>Khối & Năm học</th>
              <th>Sĩ số hiện tại</th>
              <th>Phân công môn học</th>
              <th>Trạng thái</th>
              <th className="cls-col-actions">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {classrooms.map((item) => {
              const assigned = item.assignedTeacherCount
              const total = item.subjectCount
              const percentage = total === 0 ? 0 : Math.round((assigned / total) * 100)
              const stateClass = progressClass(total > 0 && assigned === total, assigned)
              const isArchived = item.status === 'ARCHIVED'

              return (
                <tr key={item.id} className={isArchived ? 'is-archived-row' : undefined}>
                  <td data-label="Tên lớp">
                    <span className={`cls-badge-name ${isArchived ? 'is-archived' : ''}`}>
                      {item.name}
                    </span>
                  </td>
                  <td data-label="Khối & Năm học">
                    <div className="cls-grade-year">
                      <strong>Khối {item.gradeLevel}</strong>
                      <small>Năm học: {item.academicYear}</small>
                    </div>
                  </td>
                  <td data-label="Sĩ số hiện tại">
                    <span className="cls-student-count">{item.studentCount} học sinh</span>
                  </td>
                  <td data-label="Phân công môn học">
                    <div className="cls-subject-progress">
                      <div className={`cls-ratio-text ${stateClass}`}>
                        <span>
                          {assigned}/{total} môn
                        </span>
                        <span>{percentage}%</span>
                      </div>
                      <div className="cls-progress-bar" aria-hidden="true">
                        <div
                          className={`cls-progress-fill ${stateClass}`}
                          style={{ width: `${percentage}%` }}
                        />
                      </div>
                    </div>
                  </td>
                  <td data-label="Trạng thái">
                    <span className={`cls-status-pill ${isArchived ? 'is-archived' : 'is-active'}`}>
                      {isArchived ? 'Đã lưu trữ' : 'Đang học'}
                    </span>
                  </td>
                  <td data-label="Thao tác" className="cls-col-actions">
                    <button
                      type="button"
                      className="cls-btn-detail"
                      aria-label={`Mở lớp ${item.name}`}
                      onClick={() => onSelect(item.id)}
                    >
                      <span>Mở lớp</span>
                      <ArrowRight size={15} aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </div>
  )
}
