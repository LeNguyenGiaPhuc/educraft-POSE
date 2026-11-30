import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, FileUp, X } from 'lucide-react'
import type { ChangeEvent, FormEvent } from 'react'
import type { ClassroomDraft } from './classroomForm'
import type { StudentImportIssue, StudentImportRow } from './studentImport'
import { useModalAccessibility } from './useModalAccessibility'

type Props = {
  draft: ClassroomDraft
  enableExcel: boolean
  excelFileName: string
  excelPassword: string
  excelRows: StudentImportRow[]
  excelIssues: StudentImportIssue[]
  excelNormalizationNotices?: StudentImportIssue[]
  excelError: string
  isReadingFile: boolean
  formErrors: string[]
  isSaving: boolean
  onClose: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onDraftChange: (draft: ClassroomDraft) => void
  onPasswordChange: (value: string) => void
  onEnableExcelChange: (value: boolean) => void
  onFileUpload: (event: ChangeEvent<HTMLInputElement>) => void
  onRemoveFile: () => void
  onDownloadTemplate: () => void
}

export function ClassroomCreateDialog({
  draft,
  enableExcel,
  excelFileName,
  excelPassword,
  excelRows,
  excelIssues,
  excelNormalizationNotices = [],
  excelError,
  isReadingFile,
  formErrors,
  isSaving,
  onClose,
  onSubmit,
  onDraftChange,
  onPasswordChange,
  onEnableExcelChange,
  onFileUpload,
  onRemoveFile,
  onDownloadTemplate,
}: Props) {
  useModalAccessibility({
    isOpen: true,
    canClose: !isSaving && !isReadingFile,
    restoreFocus: false,
    onClose,
  })

  const errorLines = new Set(excelIssues.filter((issue) => issue.line > 0).map((issue) => issue.line))
  const excelSummary =
    excelRows.length === 0
      ? null
      : {
          total: excelRows.length,
          errorsCount: errorLines.size,
          validCount: Math.max(0, excelRows.length - errorLines.size),
        }

  return (
    <div
      className="cls-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-class-title"
      onClick={(event) => {
        if (!isSaving && !isReadingFile && event.target === event.currentTarget) onClose()
      }}
    >
      <div className="cls-modal">
        <div className="cls-modal-head is-lavender">
          <div>
            <h3 id="create-class-title">Tạo lớp học mới</h3>
            <p className="cls-modal-subtitle">
              Khởi tạo thông tin lớp và tùy chọn nhập danh sách học sinh ban đầu bằng Excel.
            </p>
          </div>
          <button
            type="button"
            className="cls-modal-close"
            onClick={onClose}
            disabled={isSaving || isReadingFile}
            aria-label="Đóng biểu mẫu tạo lớp"
            title="Đóng (Escape)"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={onSubmit} noValidate>
          <div className="cls-modal-body">
            <div className="cls-field-group">
              <div className="cls-field">
                <label htmlFor="create-name">Tên lớp *</label>
                <input
                  id="create-name"
                  autoFocus
                  required
                  placeholder="Ví dụ: 11A3"
                  value={draft.name}
                  onChange={(event) => onDraftChange({ ...draft, name: event.target.value })}
                />
              </div>
              <div className="cls-field">
                <label htmlFor="create-grade">Khối lớp *</label>
                <select
                  id="create-grade"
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
              <div className="cls-field cls-field-full">
                <label htmlFor="create-year">Năm học *</label>
                <input
                  id="create-year"
                  required
                  placeholder="Ví dụ: 2026–2027"
                  value={draft.academicYear}
                  onChange={(event) =>
                    onDraftChange({ ...draft, academicYear: event.target.value })
                  }
                />
              </div>
            </div>

            <div className="adm-notice cls-inline-notice">
              <span>
                Môn học hiện có sẽ được thêm vào lớp mới ở trạng thái <em>Chưa phân công</em>.
              </span>
            </div>

            <div className="cls-excel-card">
              <div className="cls-excel-header">
                <label htmlFor="excel-toggle" className="cls-excel-title">
                  <input
                    type="checkbox"
                    id="excel-toggle"
                    className="cls-checkbox"
                    checked={enableExcel}
                    onChange={(event) => onEnableExcelChange(event.target.checked)}
                  />
                  <span>Nhập danh sách học sinh bằng Excel cùng lúc</span>
                </label>
                <button
                  type="button"
                  className="cls-btn-template"
                  onClick={onDownloadTemplate}
                  title="Tải file mẫu Excel (.xlsx)"
                >
                  <Download size={14} /> Tải file mẫu
                </button>
              </div>

              <p className="cls-excel-help">
                File Excel (<code>.xlsx</code>) gồm 3 cột: <strong>Họ và tên</strong>,{' '}
                <strong>Tên đăng nhập</strong>, <strong>Thông tin liên hệ</strong>. Chỉ có thể tạo
                lớp khi tất cả dòng đều hợp lệ.
              </p>

              {enableExcel && (
                <>
                  {excelNormalizationNotices.length > 0 && (
                    <div className="adm-inline-note cls-inline-note-compact" role="status">
                      <CheckCircle2 size={15} />
                      <span>
                        Hệ thống đã chuẩn hóa {excelNormalizationNotices.length} giá trị trước khi tạo
                        tài khoản. Bạn có thể xem lại ở bước xác nhận.
                      </span>
                    </div>
                  )}

                  <div className="cls-field cls-field-spaced">
                    <label htmlFor="create-excel-password">Mật khẩu ban đầu *</label>
                    <input
                      id="create-excel-password"
                      type="password"
                      autoComplete="new-password"
                      required
                      placeholder="Nhập mật khẩu cho các tài khoản mới"
                      value={excelPassword}
                      onChange={(event) => onPasswordChange(event.target.value)}
                    />
                    <span className="cls-field-help">
                      Học sinh có thể đổi mật khẩu sau khi đăng nhập.
                    </span>
                  </div>

                  {!excelFileName ? (
                    <div className="cls-excel-actions">
                      <label className="cls-file-dropzone">
                        <FileUp size={15} />
                        <span>
                          {isReadingFile ? 'Đang đọc file...' : 'Chọn file danh sách (.xlsx)'}
                        </span>
                        <input
                          type="file"
                          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                          onChange={onFileUpload}
                          disabled={isReadingFile}
                        />
                      </label>
                    </div>
                  ) : (
                    <div className="cls-file-chosen">
                      <div className="cls-file-chosen-meta">
                        <FileSpreadsheet size={16} />
                        <strong>{excelFileName}</strong>
                      </div>
                      <button
                        type="button"
                        className="cls-btn-remove-file"
                        onClick={onRemoveFile}
                      >
                        Xóa file
                      </button>
                    </div>
                  )}

                  {excelError && (
                    <div className="cls-error-container" role="alert">
                      <div className="cls-error-title">
                        <AlertCircle size={15} /> Lỗi đọc file
                      </div>
                      <p className="cls-inline-alert-text">{excelError}</p>
                    </div>
                  )}

                  {excelSummary && !excelError && (
                    <div className="cls-summary-chips">
                      <div className="cls-summary-chip cls-chip-total">
                        <strong>{excelSummary.total}</strong>
                        <span>Tổng số dòng</span>
                      </div>
                      <div className="cls-summary-chip cls-chip-new">
                        <strong>{excelSummary.validCount}</strong>
                        <span>Hợp lệ</span>
                      </div>
                      <div className="cls-summary-chip cls-chip-error">
                        <strong>{excelSummary.errorsCount}</strong>
                        <span>Dòng lỗi</span>
                      </div>
                    </div>
                  )}

                  {excelIssues.length > 0 && (
                    <div className="cls-error-container" role="alert">
                      <div className="cls-error-title">
                        <AlertCircle size={15} /> Có {excelIssues.length} dòng dữ liệu không hợp lệ
                        (Không thể tạo lớp kèm file):
                      </div>
                      <div className="cls-error-list">
                        {excelIssues.map((error) => (
                          <div key={`${error.line}-${error.message}`} className="cls-error-item">
                            <span className="cls-error-line">Dòng {error.line}</span>
                            <span className="cls-error-item-text">{error.message}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {excelSummary &&
                    excelSummary.total > 0 &&
                    excelIssues.length === 0 &&
                    !excelError && (
                      <div className="adm-inline-note is-success cls-inline-note-compact">
                        <CheckCircle2 size={15} />
                        <span>{excelSummary.total} dòng hợp lệ, sẵn sàng để tạo lớp.</span>
                      </div>
                    )}
                </>
              )}
            </div>

            {formErrors.length > 0 && (
              <div className="adm-errors cls-inline-errors" role="alert">
                <strong>Vui lòng kiểm tra lại:</strong>
                <ul>
                  {formErrors.map((error) => (
                    <li key={error}>{error}</li>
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
              disabled={isReadingFile || isSaving}
            >
              Hủy
            </button>
            <button
              type="submit"
              className="cls-btn-submit"
              disabled={isSaving || isReadingFile}
              title={
                isReadingFile
                  ? 'Đang kiểm tra file Excel với máy chủ'
                  : isSaving
                    ? 'Đang tạo lớp học'
                    : undefined
              }
            >
              {isReadingFile
                ? 'Đang kiểm tra Excel...'
                : isSaving
                  ? 'Đang lưu...'
                  : 'Xác nhận tạo lớp'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
