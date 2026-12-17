import { ModalShell } from '../../../design-system/ModalShell'

type Props = {
  open: boolean
  title: string
  description: string
  confirmLabel: string
  tone?: 'primary' | 'destructive'
  busy?: boolean
  onClose: () => void
  onConfirm: () => Promise<void> | void
}

export function TeacherConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  tone = 'destructive',
  busy = false,
  onClose,
  onConfirm,
}: Props) {
  return (
    <ModalShell
      open={open}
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
            className={`ec-action ${tone === 'destructive' ? 'ec-action-destructive' : 'ec-action-primary'}`}
            onClick={() => void onConfirm()}
            disabled={busy}
          >
            {busy ? 'Đang xử lý...' : confirmLabel}
          </button>
        </>
      }
    >
      <div className="tc-confirm-copy">
        <p>{description}</p>
      </div>
    </ModalShell>
  )
}
