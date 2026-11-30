import { useState, type FormEvent } from 'react'
import { AlertTriangle, ArrowRight, UserCheck, X } from 'lucide-react'
import type { AdminAccount, AdminClassroomSummary } from '../../../lib/api/admin'
import { ApiError } from '../../../lib/api/client'
import { useModalAccessibility } from './useModalAccessibility'

type Props = {
  student: AdminAccount
  currentClassroomName: string
  classrooms: AdminClassroomSummary[]
  isLoading: boolean
  isSaving: boolean
  onClose: () => void
  onSave: (targetClassroomId: string) => Promise<void>
}

export function TransferStudentDialog({
  student,
  currentClassroomName,
  classrooms,
  isLoading,
  isSaving,
  onClose,
  onSave,
}: Props) {
  const [targetClassroomId, setTargetClassroomId] = useState('')
  const [error, setError] = useState('')

  useModalAccessibility({ isOpen: true, canClose: !isSaving, onClose })

  const selectedTarget = classrooms.find((item) => item.id === targetClassroomId) ?? null

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!targetClassroomId) {
      setError('Vui lòng chọn lớp đích.')
      return
    }

    setError('')
    try {
      await onSave(targetClassroomId)
    } catch (saveError) {
      setError(
        saveError instanceof ApiError ? saveError.message : 'Không thể chuyển học sinh. Hãy thử lại.'
      )
    }
  }

  return (
    <div
      className="cls-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="transfer-student-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isSaving) onClose()
      }}
    >
      <div className="cls-modal is-compact">
        <div className="cls-modal-head is-butter">
          <div>
            <h3 id="transfer-student-title" className="cls-modal-heading-inline">
              <UserCheck size={18} />
              <span>Chuyển học sinh sang lớp khác</span>
            </h3>
            <p className="cls-modal-subtitle">
              {student.fullName} (@{student.username})
            </p>
          </div>
          <button
            type="button"
            className="cls-modal-close"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Đóng hộp thoại chuyển lớp"
            title="Đóng (Escape)"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="cls-modal-body">
            <div className="cls-transfer-route" aria-label="Tuyến chuyển lớp">
              <div className="cls-transfer-stop">
                <span className="cls-transfer-stop-label">Lớp nguồn</span>
                <strong>{currentClassroomName}</strong>
              </div>
              <ArrowRight size={18} className="cls-transfer-arrow" aria-hidden="true" />
              <div className="cls-transfer-stop is-destination">
                <span className="cls-transfer-stop-label">Lớp đích</span>
                <strong>
                  {selectedTarget
                    ? `${selectedTarget.name} (Khối ${selectedTarget.gradeLevel})`
                    : 'Chưa chọn'}
                </strong>
              </div>
            </div>

            {isLoading ? (
              <p className="cls-inline-note">Đang tải các lớp đang hoạt động...</p>
            ) : classrooms.length === 0 ? (
              <p className="cls-inline-note">
                Không còn lớp đang hoạt động phù hợp để chuyển học sinh.
              </p>
            ) : (
              <div className="cls-field">
                <label htmlFor="transfer-target-classroom">Chọn lớp đích *</label>
                <select
                  id="transfer-target-classroom"
                  autoFocus
                  value={targetClassroomId}
                  onChange={(event) => {
                    setTargetClassroomId(event.target.value)
                    setError('')
                  }}
                  disabled={isSaving}
                  required
                >
                  <option value="">-- Chọn lớp đích --</option>
                  {classrooms.map((classroom) => (
                    <option key={classroom.id} value={classroom.id}>
                      {classroom.name} · Khối {classroom.gradeLevel} · {classroom.academicYear}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="cls-consequence-box is-warning" role="note">
              <div className="cls-consequence-title">
                <AlertTriangle size={17} />
                <span>Hệ quả khi chuyển lớp</span>
              </div>
              <p>
                Hệ thống sẽ đóng đợt học hiện tại ở lớp <strong>{currentClassroomName}</strong>, ghi
                vào tab <strong>Lịch sử phân lớp</strong> và chuyển học sinh sang lớp mới (mỗi học
                sinh chỉ thuộc tối đa một lớp hiện tại).
              </p>
            </div>

            {error && (
              <div className="cls-error-container" role="alert">
                <p className="cls-inline-alert-text">{error}</p>
              </div>
            )}
          </div>

          <div className="cls-modal-foot">
            <button
              type="button"
              className="cls-btn-cancel"
              onClick={onClose}
              disabled={isSaving}
            >
              Hủy
            </button>
            {classrooms.length > 0 && !isLoading && (
              <button
                type="submit"
                className="cls-btn-submit"
                disabled={isSaving || !targetClassroomId}
              >
                <ArrowRight size={15} />
                <span>{isSaving ? 'Đang chuyển...' : 'Xác nhận chuyển lớp'}</span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  )
}
