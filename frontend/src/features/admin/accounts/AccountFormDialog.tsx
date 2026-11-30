import { X } from 'lucide-react'
import type { FormEvent } from 'react'
import type { AdminAccount, AdminSubject } from '../../../lib/api/admin'
import { useModalAccessibility } from '../classrooms/useModalAccessibility'
import { normalizeAccountDraft, type AccountDraft } from './accountForm'

type ModalMode = 'create' | 'edit'

type Props = {
  mode: ModalMode
  accountName: string
  draft: AccountDraft
  password: string
  subjects: AdminSubject[]
  errors: string[]
  isSaving: boolean
  onClose: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onDraftChange: (draft: AccountDraft) => void
  onPasswordChange: (value: string) => void
  onClearErrors: () => void
}

type AccountRole = Exclude<AdminAccount['role'], 'ADMIN'>

export function AccountFormDialog({ mode, accountName, draft, password, subjects, errors, isSaving, onClose, onSubmit, onDraftChange, onPasswordChange, onClearErrors }: Props) {
  useModalAccessibility({ isOpen: true, canClose: !isSaving, onClose })

  return (
    <div className="adm-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="account-modal-title" onClick={(event) => { if (event.target === event.currentTarget && !isSaving) onClose() }}>
      <div className="adm-modal-window is-account-form">
        <div className="adm-modal-head">
          <h3 id="account-modal-title" className="adm-modal-title">{mode === 'create' ? 'Tạo tài khoản mới' : `Chỉnh sửa ${accountName}`}</h3>
          <button type="button" className="adm-modal-close" onClick={onClose} aria-label="Đóng biểu mẫu tài khoản" title="Đóng (Escape)"><X size={18} /></button>
        </div>
        <form onSubmit={onSubmit} onChange={onClearErrors} noValidate>
          <div className="adm-modal-body">
            <div className="adm-form-grid">
              <label>Vai trò<select autoFocus={mode === 'create'} value={draft.role} disabled={mode === 'edit'} onChange={(event) => onDraftChange({ ...draft, role: event.target.value as AccountRole })}><option value="STUDENT">Học sinh</option><option value="TEACHER">Giáo viên</option></select></label>
              <label>Họ và tên<input autoFocus={mode === 'edit'} required value={draft.fullName} onChange={(event) => onDraftChange({ ...draft, fullName: event.target.value })} onBlur={() => onDraftChange(normalizeAccountDraft(draft))} placeholder="Ví dụ: Nguyễn Minh Anh" /></label>
              <label>Tên đăng nhập<input required value={draft.username} disabled={mode === 'edit'} onChange={(event) => onDraftChange({ ...draft, username: event.target.value })} onBlur={() => onDraftChange(normalizeAccountDraft(draft))} placeholder="Ví dụ: nguyen.minh.anh" /></label>
              <label>Thông tin liên hệ<input required value={draft.contact} onChange={(event) => onDraftChange({ ...draft, contact: event.target.value })} onBlur={() => onDraftChange(normalizeAccountDraft(draft))} placeholder="Email hoặc số liên hệ" /></label>
              {mode === 'create' && <label>Mật khẩu khởi tạo<input type="password" autoComplete="new-password" value={password} onChange={(event) => onPasswordChange(event.target.value)} placeholder="Nhập mật khẩu cho tài khoản" /></label>}
              {draft.role === 'TEACHER' && <>
                <label>Bằng cấp<input value={draft.qualification} onChange={(event) => onDraftChange({ ...draft, qualification: event.target.value })} placeholder="Ví dụ: Cử nhân Sư phạm" /></label>
                <label>Môn học chuyên môn<select value={draft.specializedSubjectId} onChange={(event) => onDraftChange({ ...draft, specializedSubjectId: event.target.value })}><option value="">Chọn từ danh mục môn học</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label>
              </>}
            </div>
            {draft.role === 'STUDENT' && <p className="adm-inline-note">Có thể xếp học sinh vào lớp sau khi tạo tài khoản.</p>}
            {errors.length > 0 && <div className="adm-errors" role="alert" style={{ marginTop: 14 }}><strong>Hãy kiểm tra lại:</strong><ul>{errors.map((error) => <li key={error}>{error}</li>)}</ul></div>}
          </div>
          <div className="adm-modal-foot"><button type="button" className="adm-secondary" onClick={onClose}>Hủy</button><button type="submit" className="adm-primary" disabled={isSaving}>{isSaving ? 'Đang lưu...' : mode === 'create' ? 'Tạo tài khoản' : 'Lưu thay đổi'}</button></div>
        </form>
      </div>
    </div>
  )
}
