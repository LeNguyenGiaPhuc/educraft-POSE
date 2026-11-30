import { useMemo, useState, useRef, type ChangeEvent, type DragEvent } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  KeyRound,
  RotateCcw,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { ApiError } from '../../../lib/api/client'
import { validatePassword } from '../../../lib/accountIdentity'
import { adminApi, type AdminClassroomDetail } from '../../../lib/api/admin'
import {
  downloadStudentTemplateXlsx,
  readStudentWorkbook,
  type ImportIssue,
  type StudentImportRow,
} from './studentImport'
import { useModalAccessibility } from './useModalAccessibility'

export type StudentExcelImportClassroom = Pick<
  AdminClassroomDetail,
  'id' | 'name' | 'gradeLevel' | 'academicYear'
>

export interface StudentExcelImportModalProps {
  isOpen: boolean
  onClose: () => void
  classroom: StudentExcelImportClassroom
  onSuccess: (importedCount: number) => void
}

export function StudentExcelImportModal({
  isOpen,
  onClose,
  classroom,
  onSuccess,
}: StudentExcelImportModalProps) {
  const [fileName, setFileName] = useState('')
  const [fileSize, setFileSize] = useState<number | null>(null)
  const [importRows, setImportRows] = useState<StudentImportRow[]>([])
  const [issues, setIssues] = useState<ImportIssue[]>([])
  const [normalizationNotices, setNormalizationNotices] = useState<ImportIssue[]>([])
  const [parseError, setParseError] = useState('')
  const [tempPassword, setTempPassword] = useState('')
  const [validationToken, setValidationToken] = useState<string | null>(null)
  const [isPreviewing, setIsPreviewing] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const hasErrors = issues.length > 0
  const passwordError = tempPassword ? validatePassword(tempPassword) : null
  const isAllValid =
    !hasErrors &&
    importRows.length > 0 &&
    Boolean(tempPassword.trim()) &&
    !passwordError &&
    Boolean(validationToken)

  // Issues by line map for quick table lookup
  const issuesByLine = useMemo(() => {
    const map = new Map<number, string[]>()
    for (const issue of issues) {
      const list = map.get(issue.line) ?? []
      list.push(issue.message)
      map.set(issue.line, list)
    }
    return map
  }, [issues])

  useModalAccessibility({
    isOpen,
    canClose: !isSubmitting,
    onClose: handleCloseModal,
  })

  if (!isOpen) return null

  const activeStep = !fileName
    ? 1
    : hasErrors || isPreviewing
      ? 2
      : !tempPassword.trim() || Boolean(passwordError)
        ? 3
        : 4

  async function handleDownloadTemplate() {
    try {
      await downloadStudentTemplateXlsx()
    } catch {
      setParseError('Không thể tạo file mẫu Excel lúc này.')
    }
  }

  async function processSelectedFile(file: File) {
    setTempPassword('')
    setFileName(file.name)
    setFileSize(file.size)
    setParseError('')
    setValidationToken(null)
    setNormalizationNotices([])

    const result = await readStudentWorkbook(file)
    setImportRows(result.rows)
    setIssues(result.issues)
    setNormalizationNotices(result.normalizationNotices ?? [])

    if (result.issues.length > 0 || result.rows.length === 0) {
      setParseError(result.issues.map((i) => i.message).join(' '))
      return
    }

    setIsPreviewing(true)
    try {
      const preview = await adminApi.previewRoster(classroom.id, file)
      setImportRows(preview.rows)
      setIssues(preview.issues)
      setNormalizationNotices(preview.normalizationNotices)
      setValidationToken(preview.validationToken)
      if (!preview.isValid) {
        setParseError('File chưa hợp lệ theo dữ liệu hiện tại. Vui lòng sửa các dòng báo lỗi rồi tải lại.')
      }
    } catch (error) {
      const message = error instanceof ApiError ? error.message : 'Không thể kiểm tra file với máy chủ.'
      setParseError(message)
      setIssues(result.rows.map((row) => ({ line: row.line, message })))
      setValidationToken(null)
      setNormalizationNotices([])
    } finally {
      setIsPreviewing(false)
    }
  }

  async function handleFileSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    await processSelectedFile(file)
  }

  function handleDragOver(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setIsDragging(true)
  }

  function handleDragLeave(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setIsDragging(false)
  }

  async function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setIsDragging(false)
    const file = e.dataTransfer.files?.[0]
    if (!file) return
    await processSelectedFile(file)
  }

  function handleReset() {
    setFileName('')
    setFileSize(null)
    setImportRows([])
    setIssues([])
    setNormalizationNotices([])
    setParseError('')
    setTempPassword('')
    setValidationToken(null)
    setIsPreviewing(false)
    setIsSubmitting(false)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  function handleCloseModal() {
    handleReset()
    onClose()
  }

  async function handleConfirmImport() {
    if (!isAllValid || !validationToken) return

    setIsSubmitting(true)
    setParseError('')
    try {
      const result = await adminApi.commitRoster(classroom.id, {
        validationToken,
        defaultPassword: tempPassword.trim(),
        rows: importRows,
      })
      handleReset()
      onSuccess(result.importedCount)
      onClose()
    } catch (error) {
      setParseError(error instanceof ApiError ? error.message : 'Không thể nhập danh sách học sinh.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div
      className="cls-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-excel-modal-title"
      onClick={(event) => {
        if (!isSubmitting && event.target === event.currentTarget) {
          handleCloseModal()
        }
      }}
    >
      <div className="cls-modal cls-import-modal">
        {/* Modal Header */}
        <div className="cls-modal-head is-lavender">
          <div>
            <h3 id="import-excel-modal-title" className="cls-modal-heading-inline">
              <FileSpreadsheet size={19} aria-hidden="true" />
              <span>
                Nhập danh sách học sinh · Lớp {classroom.name} (Khối {classroom.gradeLevel} ·{' '}
                {classroom.academicYear})
              </span>
            </h3>
            <p className="cls-modal-subtitle">
              Kiểm tra từng dòng dữ liệu và thiết lập mật khẩu ban đầu trước khi tạo tài khoản.
            </p>
          </div>
          <button
            type="button"
            className="cls-modal-close"
            onClick={handleCloseModal}
            disabled={isSubmitting}
            aria-label="Đóng cửa sổ nhập Excel"
            title="Đóng (Escape)"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="cls-modal-body cls-import-body">
          <ol className="cls-import-steps" aria-label="Các bước nhập danh sách">
            <li className={`cls-import-step ${activeStep > 1 ? 'is-done' : 'is-current'}`}>
              1. Chọn file
            </li>
            <li
              className={`cls-import-step ${
                activeStep > 2 ? 'is-done' : activeStep === 2 ? 'is-current' : ''
              }`}
            >
              2. Đối chiếu
            </li>
            <li
              className={`cls-import-step ${
                activeStep > 3 ? 'is-done' : activeStep === 3 ? 'is-current' : ''
              }`}
            >
              3. Mật khẩu
            </li>
            <li className={`cls-import-step ${activeStep === 4 ? 'is-current' : ''}`}>
              4. Xác nhận
            </li>
          </ol>

          {/* Instructions and Download Template */}
          <div className="cls-import-topbar">
            <div className="cls-import-guide">
              <p>
                File Excel (<code>.xlsx</code>) có hàng đầu gồm đúng 3 cột theo thứ tự:
                <strong> Họ và tên</strong>, <strong>Tên đăng nhập</strong>,{' '}
                <strong>Thông tin liên hệ</strong>. Kiểm tra từng dòng trước khi thêm học sinh vào
                lớp.
              </p>
            </div>
            <button
              type="button"
              className="cls-btn-template"
              onClick={handleDownloadTemplate}
            >
              <Download size={15} aria-hidden="true" /> Tải file mẫu .xlsx
            </button>
          </div>

          {/* Upload Area / Dropzone */}
          {!fileName ? (
            <div
              className={`cls-dropzone ${isDragging ? 'is-dragging' : ''}`}
              role="button"
              tabIndex={0}
              aria-label="Chọn file Excel danh sách học sinh"
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  fileInputRef.current?.click()
                }
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={handleFileSelected}
                style={{ display: 'none' }}
              />
              <div className="cls-dropzone-icon" aria-hidden="true">
                <Upload size={26} />
              </div>
              <div className="cls-dropzone-text">
                <strong>Nhấn để chọn file hoặc kéo thả file Excel (.xlsx) vào đây</strong>
                <span>Hệ thống chỉ chấp nhận file định dạng .xlsx có cấu trúc chuẩn 3 cột</span>
              </div>
            </div>
          ) : (
            <div className="cls-file-selected-bar">
              <div className="cls-file-info">
                <FileText size={20} className="cls-file-icon" aria-hidden="true" />
                <div>
                  <strong>{fileName}</strong>
                  {fileSize !== null && fileSize > 0 && (
                    <small>({(fileSize / 1024).toFixed(1)} KB)</small>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="cls-btn-reupload"
                onClick={handleReset}
              >
                <RotateCcw size={14} aria-hidden="true" /> Đổi file khác
              </button>
            </div>
          )}

          {/* Password field for the import batch */}
          {importRows.length > 0 && (
            <div className="cls-field cls-import-password-box">
              <label htmlFor="temp-import-password" className="cls-password-label">
                <KeyRound size={15} aria-hidden="true" />
                <span>Mật khẩu tạm chung cho đợt import *</span>
              </label>
              <input
                id="temp-import-password"
                type="password"
                autoComplete="new-password"
                placeholder="Nhập mật khẩu tạm cấp cho toàn bộ học sinh mới..."
                value={tempPassword}
                onChange={(e) => setTempPassword(e.target.value)}
                minLength={8}
                required
              />
              <small className="cls-field-help">
                Mật khẩu khởi tạo phải có ít nhất 8 ký tự. Học sinh có thể đổi lại sau khi đăng nhập.
              </small>
              {passwordError && (
                <small className="cls-inline-alert-text" role="alert">
                  {passwordError}
                </small>
              )}
            </div>
          )}

          {/* Parse error */}
          {parseError && (
            <div className="cls-error-container" role="alert">
              <div className="cls-error-title">
                <AlertCircle size={15} aria-hidden="true" /> Lỗi cấu trúc file Excel
              </div>
              <p className="cls-inline-alert-text">{parseError}</p>
            </div>
          )}

          {normalizationNotices.length > 0 && issues.length === 0 && (
            <div className="adm-inline-note cls-inline-note-compact" role="status">
              <CheckCircle2 size={15} aria-hidden="true" />
              <span>
                Hệ thống đã chuẩn hóa {normalizationNotices.length} giá trị trước khi nhập.
              </span>
            </div>
          )}

          {/* Statistics Cards */}
          {importRows.length > 0 && (
            <div className="cls-import-stats">
              <div className="cls-import-stat-card is-total">
                <div className="cls-stat-icon is-students" aria-hidden="true">
                  <Users size={20} />
                </div>
                <div className="cls-stat-info">
                  <span className="cls-stat-value">{importRows.length}</span>
                  <span className="cls-stat-label">Tổng số dòng</span>
                </div>
              </div>

              <div className="cls-import-stat-card is-valid">
                <div className="cls-stat-icon is-active" aria-hidden="true">
                  <UserPlus size={20} />
                </div>
                <div className="cls-stat-info">
                  <span className={`cls-stat-value ${issues.length === 0 ? 'is-ok' : 'is-muted'}`}>
                    {issues.length === 0 ? importRows.length : 0}
                  </span>
                  <span className="cls-stat-label">Tài khoản hợp lệ</span>
                </div>
              </div>

              <div className="cls-import-stat-card is-issues">
                <div
                  className={`cls-stat-icon ${issues.length > 0 ? 'is-danger' : 'is-neutral'}`}
                  aria-hidden="true"
                >
                  <AlertCircle size={20} />
                </div>
                <div className="cls-stat-info">
                  <span className={`cls-stat-value ${issues.length > 0 ? 'is-danger' : 'is-muted'}`}>
                    {issues.length}
                  </span>
                  <span className="cls-stat-label">Dòng phát hiện lỗi</span>
                </div>
              </div>
            </div>
          )}

          {/* Atomic Warning Banner if errors exist */}
          {hasErrors && (
            <div className="cls-atomic-banner" role="alert">
              <div className="cls-atomic-title">
                <AlertTriangle size={17} aria-hidden="true" />
                <span>
                  File có {issues.length} lỗi. Vui lòng sửa lại file và tải lên lại (nguyên tắc:
                  không nhập một phần).
                </span>
              </div>
              <p className="cls-atomic-copy">
                Hệ thống đảm bảo tính toàn vẹn (Atomic All-or-Nothing). Không có tài khoản nào được
                tạo cho đến khi toàn bộ các dòng đều hợp lệ 100%.
              </p>
            </div>
          )}

          {/* All Valid Banner */}
          {isAllValid && (
            <div className="cls-success-banner cls-success-compact" role="status">
              <CheckCircle2 size={18} aria-hidden="true" />
              <div>
                <strong>
                  Hợp lệ 100%! Toàn bộ {importRows.length} học sinh đủ điều kiện để tạo tài khoản và
                  thêm vào lớp {classroom.name}.
                </strong>
                <p className="cls-success-subcopy">
                  Sẵn sàng tạo tài khoản và thêm học sinh vào lớp.
                </p>
              </div>
            </div>
          )}

          {/* Full Preview Table */}
          {importRows.length > 0 && (
            <div className="cls-preview-table-wrapper">
              <div className="cls-preview-table-head">
                <h4>Xem trước chi tiết từng dòng ({importRows.length} dòng)</h4>
                <small>Kiểm tra kỹ thông tin trước khi xác nhận nhập</small>
              </div>
              <div className="cls-table-scroll">
                <table className="cls-table cls-preview-table is-tabular">
                  <thead>
                    <tr>
                      <th className="cls-col-index">Dòng #</th>
                      <th>Họ và tên</th>
                      <th>Tên đăng nhập</th>
                      <th>Thông tin liên hệ</th>
                      <th className="cls-col-status">Trạng thái</th>
                      <th>Chi tiết lỗi / Ghi chú</th>
                    </tr>
                  </thead>
                  <tbody>
                    {importRows.map((row) => {
                      const rowIssues = issuesByLine.get(row.line) ?? []
                      const isError = rowIssues.length > 0
                      return (
                        <tr
                          key={row.line}
                          className={isError ? 'cls-row-error' : 'cls-row-new'}
                        >
                          <td className="cls-col-index">
                            <span className="cls-row-num">{row.line}</span>
                          </td>
                          <td>
                            <strong>{row.fullName || '—'}</strong>
                            {row.original?.fullName && (
                              <small className="cls-diff-original">
                                Gốc: {row.original.fullName}
                              </small>
                            )}
                          </td>
                          <td>
                            <code className="cls-username-pill">{row.username || '—'}</code>
                            {row.original?.username && (
                              <small className="cls-diff-original">
                                Gốc: {row.original.username}
                              </small>
                            )}
                          </td>
                          <td>
                            <span className="cls-contact-text">{row.contact || '—'}</span>
                            {row.original?.contact && (
                              <small className="cls-diff-original">
                                Gốc: {row.original.contact}
                              </small>
                            )}
                          </td>
                          <td className="cls-col-status">
                            {isError ? (
                              <span className="cls-status-pill cls-pill-err">
                                <AlertCircle size={13} aria-hidden="true" /> Lỗi
                              </span>
                            ) : (
                              <span className="cls-status-pill cls-pill-new">
                                <UserPlus size={13} aria-hidden="true" /> Hợp lệ
                              </span>
                            )}
                          </td>
                          <td>
                            {isError ? (
                              <span className="cls-row-message is-error">
                                {rowIssues.join(' ')}
                              </span>
                            ) : (
                              <span className="cls-row-message is-success">
                                Đủ điều kiện tạo tài khoản mới
                              </span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="cls-modal-foot">
          <button
            type="button"
            className="cls-btn-cancel"
            onClick={handleCloseModal}
            disabled={isSubmitting}
          >
            Đóng
          </button>
          <button
            type="button"
            className="cls-btn-submit"
            onClick={handleConfirmImport}
            disabled={!isAllValid || isPreviewing || isSubmitting}
            title={
              importRows.length === 0
                ? 'Vui lòng tải lên file Excel (.xlsx)'
                : hasErrors
                  ? 'File có dòng lỗi. Vui lòng sửa lại toàn bộ file trước khi nhập.'
                  : !tempPassword.trim()
                    ? 'Vui lòng nhập mật khẩu tạm cho đợt import'
                    : isPreviewing
                      ? 'Đang kiểm tra file với máy chủ'
                      : isSubmitting
                        ? 'Đang nhập danh sách'
                        : 'Xác nhận tạo tài khoản và thêm học sinh vào lớp'
            }
          >
            <UserPlus size={16} aria-hidden="true" />
            <span>
              {isPreviewing
                ? 'Đang kiểm tra...'
                : isSubmitting
                  ? 'Đang nhập...'
                  : `Xác nhận nhập danh sách${importRows.length > 0 ? ` (${importRows.length} học sinh)` : ''}`}
            </span>
          </button>
        </div>
      </div>
    </div>
  )
}
