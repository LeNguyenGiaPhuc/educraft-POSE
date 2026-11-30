import { X } from 'lucide-react'
import type { AccountDraft } from './accountForm'

type Props = {
  draft: AccountDraft
  password: string
  subjectName?: string
  isSaving: boolean
  onBack: () => void
  onConfirm: () => void | Promise<void>
}

export function AccountPreviewDialog({ draft, subjectName, isSaving, onBack, onConfirm }: Props) {
  return (
    <div className="adm-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="account-preview-title">
      <div className="adm-modal-window is-account-preview">
        <div className="adm-modal-head">
          <div>
            <h3 id="account-preview-title" className="adm-modal-title">Xác nhận tạo tài khoản</h3>
            <p className="adm-modal-description">Kiểm tra thông tin trước khi tạo.</p>
          </div>
          <button type="button" className="adm-modal-close" onClick={onBack} aria-label="Quay lại biểu mẫu"><X size={18} /></button>
        </div>

        <div className="adm-modal-body">
          <dl className="adm-facts">
            <div><dt>Vai trò</dt><dd>{draft.role === 'TEACHER' ? 'Giáo viên' : 'Học sinh'}</dd></div>
            <div><dt>Họ và tên</dt><dd>{draft.fullName.trim()}</dd></div>
            <div><dt>Tên đăng nhập</dt><dd>{draft.username.trim()}</dd></div>
            <div><dt>Thông tin liên hệ</dt><dd>{draft.contact.trim()}</dd></div>
            <div><dt>Mật khẩu khởi tạo</dt><dd>Đã nhập</dd></div>
            {draft.role === 'TEACHER' && <>
              <div><dt>Bằng cấp</dt><dd>{draft.qualification.trim()}</dd></div>
              <div><dt>Môn chuyên môn</dt><dd>{subjectName ?? 'Chưa xác định'}</dd></div>
            </>}
          </dl>
        </div>

        <div className="adm-modal-foot">
          <button type="button" className="adm-secondary" onClick={onBack} disabled={isSaving}>Quay lại chỉnh sửa</button>
          <button type="button" className="adm-primary" autoFocus onClick={() => void onConfirm()} disabled={isSaving}>
            {isSaving ? 'Đang tạo...' : 'Xác nhận tạo tài khoản'}
          </button>
        </div>
      </div>
    </div>
  )
}
