import { useState, type FormEvent } from 'react'
import { KeyRound } from 'lucide-react'
import { ApiError } from '../lib/api/client'
import { authApi } from '../lib/api/auth'
import { getPasswordChangeErrors, type PasswordChangeErrors } from '../lib/auth/passwordRules'
import './ChangePasswordDialog.css'
import { ModalShell } from '../design-system/ModalShell'

type Props = {
  isOpen: boolean
  onClose: () => void
}

export function ChangePasswordDialog({ isOpen, onClose }: Props) {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [errors, setErrors] = useState<PasswordChangeErrors>({})
  const [requestError, setRequestError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  function resetForm() {
    setCurrentPassword('')
    setNewPassword('')
    setConfirmation('')
    setErrors({})
    setRequestError('')
    setSuccessMessage('')
  }

  function closeDialog() {
    if (isSaving) return
    resetForm()
    onClose()
  }

  function clearMessages() {
    setErrors({})
    setRequestError('')
    setSuccessMessage('')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const validationErrors = getPasswordChangeErrors({ currentPassword, newPassword, confirmation })
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors)
      setRequestError('')
      setSuccessMessage('')
      return
    }

    setErrors({})
    setRequestError('')
    setSuccessMessage('')
    setIsSaving(true)

    try {
      await authApi.changePassword(currentPassword, newPassword)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmation('')
      setSuccessMessage('Đổi mật khẩu thành công. Các phiên đăng nhập khác đã được thu hồi.')
    } catch (error) {
      setRequestError(error instanceof ApiError ? error.message : 'Không thể đổi mật khẩu. Hãy thử lại.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <ModalShell open={isOpen} title="Đổi mật khẩu" onClose={closeDialog} busy={isSaving}>
      <form onSubmit={handleSubmit} noValidate>
        <div className="change-password-body">
          <label>
            Mật khẩu hiện tại
            <input type="password" autoComplete="current-password" value={currentPassword} aria-invalid={Boolean(errors.currentPassword)} aria-describedby={errors.currentPassword ? 'current-password-error' : undefined} onChange={(event) => { setCurrentPassword(event.target.value); clearMessages() }} />
            {errors.currentPassword && <span id="current-password-error" className="change-password-field-error">{errors.currentPassword}</span>}
          </label>
          <label>
            Mật khẩu mới
            <input type="password" autoComplete="new-password" value={newPassword} aria-invalid={Boolean(errors.newPassword)} aria-describedby={`new-password-help${errors.newPassword ? ' new-password-error' : ''}`} onChange={(event) => { setNewPassword(event.target.value); clearMessages() }} />
            <span id="new-password-help" className="change-password-help">Từ 6 đến 128 ký tự.</span>
            {errors.newPassword && <span id="new-password-error" className="change-password-field-error">{errors.newPassword}</span>}
          </label>
          <label>
            Nhập lại mật khẩu mới
            <input type="password" autoComplete="new-password" value={confirmation} aria-invalid={Boolean(errors.confirmation)} aria-describedby={errors.confirmation ? 'confirmation-password-error' : undefined} onChange={(event) => { setConfirmation(event.target.value); clearMessages() }} />
            {errors.confirmation && <span id="confirmation-password-error" className="change-password-field-error">{errors.confirmation}</span>}
          </label>
          {requestError && <p className="change-password-error" role="alert">{requestError}</p>}
          {successMessage && <p className="change-password-success" role="status">{successMessage}</p>}
        </div>
        <div className="change-password-foot">
          <button type="button" className="change-password-secondary" onClick={closeDialog} disabled={isSaving}>Hủy</button>
          <button type="submit" className="change-password-primary" disabled={isSaving}><KeyRound size={16} /> {isSaving ? 'Đang lưu...' : 'Lưu mật khẩu mới'}</button>
        </div>
      </form>
    </ModalShell>
  )
}
