import type { AdminSubject } from '../../../lib/api/admin'
import { ModalShell } from '../../../design-system/ModalShell'

type Props = {
  subject: AdminSubject | null
  busy: boolean
  onClose: () => void
  onConfirm: (subject: AdminSubject) => Promise<void>
}

export function SubjectStatusDialog({ subject, busy, onClose, onConfirm }: Props) {
  const nextActive = subject ? !subject.isActive : false
  const title = nextActive ? 'Áp dụng lại môn học' : 'Ngừng áp dụng môn học'
  const actionLabel = nextActive ? 'Áp dụng lại' : 'Ngừng áp dụng'

  return (
    <ModalShell
      open={Boolean(subject)}
      title={title}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className="ec-action ec-action-outline" onClick={onClose} disabled={busy}>
            Hủy
          </button>
          <button
            type="button"
            className="ec-action ec-action-primary"
            disabled={busy || !subject}
            onClick={() => {
              if (subject) void onConfirm(subject)
            }}
          >
            <span className="ec-action-mark" aria-hidden="true" />
            <span>{busy ? 'Đang cập nhật...' : actionLabel}</span>
          </button>
        </>
      }
    >
      {subject && (
        <div className="sbj-confirm-body">
          <p>
            {nextActive
              ? `Áp dụng lại môn “${subject.name}” để môn học có thể được chọn khi thiết lập lớp mới?`
              : `Ngừng áp dụng môn “${subject.name}”? Các lớp hiện tại đang liên kết (${subject.classroomCount}) vẫn giữ nguyên môn học này.`}
          </p>
        </div>
      )}
    </ModalShell>
  )
}
