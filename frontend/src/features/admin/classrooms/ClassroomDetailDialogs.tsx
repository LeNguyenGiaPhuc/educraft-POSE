import {
  AlertCircle,
  AlertTriangle,
  Award,
  Check,
  Lock,
  Mail,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import type { FormEvent } from 'react'
import type {
  AdminAccount,
  AdminClassroomSummary,
  AdminEligibleTeacher,
  AdminUnassignedStudent,
} from '../../../lib/api/admin'
import { getDisplayInitial, type ClassroomDraft } from './classroomForm'
import type { ClassroomSubjectRow, SubjectOption } from './ClassroomDetailTables'
import { useModalAccessibility } from './useModalAccessibility'

type EditClassroomDialogProps = {
  classroomName: string
  draft: ClassroomDraft
  errors: string[]
  isMutating: boolean
  onDraftChange: (draft: ClassroomDraft) => void
  onClose: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}

export function EditClassroomDialog({
  classroomName,
  draft,
  errors,
  isMutating,
  onDraftChange,
  onClose,
  onSubmit,
}: EditClassroomDialogProps) {
  useModalAccessibility({ isOpen: true, canClose: !isMutating, onClose })

  return (
    <div
      className="cls-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-class-title"
      onClick={(event) => {
        if (!isMutating && event.target === event.currentTarget) onClose()
      }}
    >
      <div className="cls-modal">
        <div className="cls-modal-head is-lavender">
          <div>
            <h3 id="edit-class-title">Chỉnh sửa thông tin lớp {classroomName}</h3>
            <p className="cls-modal-subtitle">
              Cập nhật tên lớp, khối lớp hoặc năm học áp dụng cho lớp đang hoạt động.
            </p>
          </div>
          <button
            type="button"
            className="cls-modal-close"
            onClick={onClose}
            disabled={isMutating}
            aria-label="Đóng biểu mẫu chỉnh sửa lớp"
            title="Đóng (Escape)"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={onSubmit}>
          <div className="cls-modal-body">
            <div className="cls-field">
              <label htmlFor="edit-name">Tên lớp học *</label>
              <input
                id="edit-name"
                type="text"
                autoFocus
                value={draft.name}
                onChange={(event) => onDraftChange({ ...draft, name: event.target.value })}
                required
              />
            </div>

            <div className="cls-field-group">
              <div className="cls-field">
                <label htmlFor="edit-grade">Khối lớp *</label>
                <select
                  id="edit-grade"
                  value={draft.gradeLevel}
                  onChange={(event) =>
                    onDraftChange({ ...draft, gradeLevel: Number(event.target.value) })
                  }
                >
                  <option value={10}>Khối 10</option>
                  <option value={11}>Khối 11</option>
                  <option value={12}>Khối 12</option>
                </select>
              </div>

              <div className="cls-field">
                <label htmlFor="edit-year">Năm học *</label>
                <input
                  id="edit-year"
                  type="text"
                  value={draft.academicYear}
                  onChange={(event) => onDraftChange({ ...draft, academicYear: event.target.value })}
                  required
                />
              </div>
            </div>

            {errors.length > 0 && (
              <div className="adm-errors" role="alert">
                <strong>Vui lòng kiểm tra lại:</strong>
                <ul>
                  {errors.map((err) => (
                    <li key={err}>{err}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="cls-modal-foot">
            <button
              type="button"
              className="cls-btn-cancel"
              onClick={onClose}
              disabled={isMutating}
            >
              Hủy
            </button>
            <button type="submit" className="cls-btn-submit" disabled={isMutating}>
              {isMutating ? 'Đang lưu...' : 'Lưu thay đổi'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

type ArchiveClassroomDialogProps = {
  classroom: Pick<AdminClassroomSummary, 'name' | 'academicYear'>
  isMutating: boolean
  onClose: () => void
  onConfirm: () => void
}

export function ArchiveClassroomDialog({
  classroom,
  isMutating,
  onClose,
  onConfirm,
}: ArchiveClassroomDialogProps) {
  useModalAccessibility({ isOpen: true, canClose: !isMutating, onClose })

  return (
    <div
      className="cls-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="archive-class-title"
      onClick={(event) => {
        if (!isMutating && event.target === event.currentTarget) onClose()
      }}
    >
      <div className="cls-modal is-compact">
        <div className="cls-modal-head is-clay">
          <div>
            <h3 id="archive-class-title" className="is-danger-heading">
              <Lock size={18} />
              <span>Xác nhận lưu trữ lớp {classroom.name}</span>
            </h3>
            <p className="cls-modal-subtitle">Năm học {classroom.academicYear}</p>
          </div>
          <button
            type="button"
            className="cls-modal-close"
            onClick={onClose}
            disabled={isMutating}
            aria-label="Đóng hộp thoại lưu trữ lớp"
            title="Đóng (Escape)"
          >
            <X size={18} />
          </button>
        </div>

        <div className="cls-modal-body">
          <div className="cls-consequence-box is-danger" role="note">
            <div className="cls-consequence-title">
              <AlertTriangle size={18} />
              <span>Hệ quả: lớp chuyển sang chế độ chỉ đọc (không thể hoàn tác)</span>
            </div>
            <p>
              Toàn bộ học sinh đang thuộc lớp này sẽ được đóng đợt học hiện tại và lưu vào tab{' '}
              <strong>Lịch sử phân lớp</strong>. Sau khi lưu trữ, không thể chỉnh sửa thông tin lớp,
              phân công lại giáo viên hay thêm, chuyển, xóa học sinh; dữ liệu vẫn được giữ nguyên để tra cứu.
            </p>
          </div>

          <p className="cls-confirm-question">
            Bạn có chắc chắn muốn lưu trữ lớp <strong>{classroom.name}</strong> ({classroom.academicYear}) không?
          </p>
        </div>

        <div className="cls-modal-foot">
          <button
            type="button"
            className="cls-btn-cancel"
            onClick={onClose}
            disabled={isMutating}
          >
            Hủy bỏ
          </button>
          <button
            type="button"
            className="cls-btn-danger"
            onClick={onConfirm}
            disabled={isMutating}
          >
            {isMutating ? 'Đang lưu...' : 'Xác nhận lưu trữ lớp'}
          </button>
        </div>
      </div>
    </div>
  )
}

type AssignTeacherDialogProps = {
  classroomName: string
  assigningSubject: { cs: ClassroomSubjectRow; subject: SubjectOption }
  eligibleTeachers: AdminEligibleTeacher[]
  selectedTeacherId: string | null
  isMutating: boolean
  onSelectTeacher: (teacherId: string | null) => void
  onClose: () => void
  onSave: () => void
}

export function AssignTeacherDialog({
  classroomName,
  assigningSubject,
  eligibleTeachers,
  selectedTeacherId,
  isMutating,
  onSelectTeacher,
  onClose,
  onSave,
}: AssignTeacherDialogProps) {
  useModalAccessibility({ isOpen: true, canClose: !isMutating, onClose })

  return (
    <div
      className="cls-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="assign-teacher-title"
      onClick={(event) => {
        if (!isMutating && event.target === event.currentTarget) onClose()
      }}
    >
      <div className="cls-modal is-medium">
        <div className="cls-modal-head is-matcha">
          <div>
            <h3 id="assign-teacher-title">
              Môn {assigningSubject.subject.name} · Lớp {classroomName}
            </h3>
            <p className="cls-modal-subtitle">
              Chọn giáo viên có chuyên môn {assigningSubject.subject.name} phụ trách lớp này.
            </p>
          </div>
          <button
            type="button"
            className="cls-modal-close"
            onClick={onClose}
            disabled={isMutating}
            aria-label="Đóng hộp thoại phân công giáo viên"
            title="Đóng (Escape)"
          >
            <X size={18} />
          </button>
        </div>

        <div className="cls-modal-body">
          {eligibleTeachers.length === 0 ? (
            <div className="cls-no-teachers-box">
              <AlertCircle size={32} className="cls-warning-icon" />
              <h4>Chưa có giáo viên nào có chuyên môn môn học này đang hoạt động</h4>
              <p>
                Chưa có giáo viên đang hoạt động phù hợp với môn{' '}
                <strong>{assigningSubject.subject.name}</strong>.
              </p>
              <p className="cls-inline-hint">
                Cập nhật chuyên môn trong <strong>Tài khoản</strong> trước khi phân công.
              </p>
            </div>
          ) : (
            <div className="cls-teacher-picker">
              <p className="cls-dialog-lead">
                Có <strong>{eligibleTeachers.length}</strong> giáo viên đủ điều kiện chuyên môn{' '}
                <strong>{assigningSubject.subject.name}</strong>:
              </p>

              <div className="cls-teacher-options" role="radiogroup" aria-label="Danh sách giáo viên phù hợp">
                <label
                  className={`cls-teacher-option-card ${selectedTeacherId === null ? 'is-selected' : ''}`}
                >
                  <input
                    type="radio"
                    name="teacher-selection"
                    checked={selectedTeacherId === null}
                    onChange={() => onSelectTeacher(null)}
                  />
                  <div className="cls-teacher-option-body">
                    <strong>Chưa phân công (để trống)</strong>
                    <small>Không chỉ định giáo viên phụ trách môn này lúc này</small>
                  </div>
                </label>

                {eligibleTeachers.map((teacher) => (
                  <label
                    key={teacher.id}
                    className={`cls-teacher-option-card ${selectedTeacherId === teacher.id ? 'is-selected' : ''}`}
                  >
                    <input
                      type="radio"
                      name="teacher-selection"
                      checked={selectedTeacherId === teacher.id}
                      onChange={() => onSelectTeacher(teacher.id)}
                    />
                    <div className="cls-teacher-avatar-sm" aria-hidden="true">
                      {getDisplayInitial(teacher.fullName)}
                    </div>
                    <div className="cls-teacher-option-body">
                      <div className="cls-teacher-option-name">
                        <strong>{teacher.fullName}</strong>
                        <span className="cls-opt-role">@{teacher.username}</span>
                      </div>
                      <div className="cls-teacher-option-meta">
                        <span>
                          <Mail size={13} /> {teacher.contact}
                        </span>
                        {teacher.qualification && (
                          <span>
                            <Award size={13} /> {teacher.qualification}
                          </span>
                        )}
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="cls-modal-foot">
          <button
            type="button"
            className="cls-btn-cancel"
            onClick={onClose}
            disabled={isMutating}
          >
            Hủy bỏ
          </button>
          <button
            type="button"
            className="cls-btn-submit cls-btn-assign-confirm"
            onClick={onSave}
            disabled={isMutating}
          >
            <Check size={15} /> {isMutating ? 'Đang lưu...' : 'Xác nhận phân công'}
          </button>
        </div>
      </div>
    </div>
  )
}

type AddStudentDialogProps = {
  classroomName: string
  unassignedStudents: AdminUnassignedStudent[]
  selectedStudentId: string
  studentFormError: string
  isMutating: boolean
  onSelectStudent: (studentId: string) => void
  onClose: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}

export function AddStudentDialog({
  classroomName,
  unassignedStudents,
  selectedStudentId,
  studentFormError,
  isMutating,
  onSelectStudent,
  onClose,
  onSubmit,
}: AddStudentDialogProps) {
  useModalAccessibility({ isOpen: true, canClose: !isMutating, onClose })

  return (
    <div
      className="cls-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-student-title"
      onClick={(event) => {
        if (!isMutating && event.target === event.currentTarget) onClose()
      }}
    >
      <div className="cls-modal is-compact">
        <div className="cls-modal-head is-matcha">
          <div>
            <h3 id="add-student-title">Thêm học sinh vào lớp {classroomName}</h3>
            <p className="cls-modal-subtitle">Chọn học sinh đang hoạt động chưa xếp lớp.</p>
          </div>
          <button
            type="button"
            className="cls-modal-close"
            onClick={onClose}
            disabled={isMutating}
            aria-label="Đóng hộp thoại thêm học sinh"
            title="Đóng (Escape)"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={onSubmit}>
          <div className="cls-modal-body">
            {unassignedStudents.length === 0 ? (
              <div className="cls-empty-box is-modal-empty">
                <Users size={34} className="cls-empty-icon is-warning" />
                <h4>Không có học sinh chưa có lớp</h4>
                <p>
                  Tất cả tài khoản học sinh đang hoạt động đều đã thuộc một lớp học. Hãy tạo tài khoản
                  mới tại mục <strong>Quản lý tài khoản</strong> trước khi thêm thủ công, hoặc dùng nút{' '}
                  <strong>Nhập từ Excel</strong>.
                </p>
              </div>
            ) : (
              <div className="cls-field">
                <label htmlFor="manual-student-select">Chọn tài khoản học sinh *</label>
                <select
                  id="manual-student-select"
                  autoFocus
                  value={selectedStudentId}
                  onChange={(event) => onSelectStudent(event.target.value)}
                  required
                >
                  <option value="">
                    -- Chọn học sinh ({unassignedStudents.length} học sinh chưa có lớp) --
                  </option>
                  {unassignedStudents.map((student) => (
                    <option key={student.id} value={student.id}>
                      {student.fullName} (@{student.username}) — {student.contact}
                    </option>
                  ))}
                </select>
                <small className="cls-field-help">
                  Chỉ hiển thị các tài khoản vai trò Học sinh đang hoạt động và chưa thuộc lớp nào.
                </small>
              </div>
            )}

            {studentFormError && (
              <div className="cls-error-container" role="alert">
                <div className="cls-error-title">
                  <AlertCircle size={15} /> Không thể thêm học sinh
                </div>
                <p className="cls-inline-alert-text">{studentFormError}</p>
              </div>
            )}
          </div>

          <div className="cls-modal-foot">
            <button
              type="button"
              className="cls-btn-cancel"
              onClick={onClose}
              disabled={isMutating}
            >
              Hủy
            </button>
            {unassignedStudents.length > 0 && (
              <button type="submit" className="cls-btn-submit" disabled={isMutating}>
                <UserPlus size={15} /> {isMutating ? 'Đang lưu...' : 'Thêm vào lớp'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  )
}

type RemoveStudentDialogProps = {
  student: AdminAccount
  classroomName: string
  isMutating: boolean
  onClose: () => void
  onConfirm: () => void
}

export function RemoveStudentDialog({
  student,
  classroomName,
  isMutating,
  onClose,
  onConfirm,
}: RemoveStudentDialogProps) {
  useModalAccessibility({ isOpen: true, canClose: !isMutating, onClose })

  return (
    <div
      className="cls-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="remove-student-title"
      onClick={(event) => {
        if (!isMutating && event.target === event.currentTarget) onClose()
      }}
    >
      <div className="cls-modal is-compact">
        <div className="cls-modal-head is-clay">
          <div>
            <h3 id="remove-student-title" className="is-danger-heading">
              <UserMinus size={18} />
              <span>Chuyển học sinh ra khỏi lớp</span>
            </h3>
            <p className="cls-modal-subtitle">
              {student.fullName} (@{student.username}) · Lớp {classroomName}
            </p>
          </div>
          <button
            type="button"
            className="cls-modal-close"
            onClick={onClose}
            disabled={isMutating}
            aria-label="Đóng hộp thoại chuyển học sinh ra khỏi lớp"
            title="Đóng (Escape)"
          >
            <X size={18} />
          </button>
        </div>

        <div className="cls-modal-body">
          <div className="cls-consequence-box is-danger" role="note">
            <div className="cls-consequence-title">
              <AlertTriangle size={18} />
              <span>Hệ quả khi chuyển ra khỏi lớp {classroomName}</span>
            </div>
            <p>
              Học sinh <strong>{student.fullName}</strong> sẽ rời khỏi danh sách hiện tại, chuyển sang trạng
              thái <strong>Chưa xếp lớp</strong> và được lưu vào tab <strong>Lịch sử phân lớp</strong> để
              tra cứu hoặc phân vào lớp khác sau này.
            </p>
          </div>
        </div>

        <div className="cls-modal-foot">
          <button
            type="button"
            className="cls-btn-cancel"
            onClick={onClose}
            disabled={isMutating}
          >
            Hủy
          </button>
          <button
            type="button"
            className="cls-btn-danger"
            onClick={onConfirm}
            disabled={isMutating}
          >
            {isMutating ? 'Đang lưu...' : 'Xác nhận chuyển ra'}
          </button>
        </div>
      </div>
    </div>
  )
}
