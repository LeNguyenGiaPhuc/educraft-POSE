import { Check, FileSpreadsheet, X } from 'lucide-react'
import type { ClassroomDraft } from './classroomForm'
import type { StudentImportIssue, StudentImportRow } from './studentImport'
import { useModalAccessibility } from './useModalAccessibility'

type Props = {
  draft: ClassroomDraft
  excelFileName?: string
  studentCount: number
  studentRows?: StudentImportRow[]
  normalizationNotices?: StudentImportIssue[]
  errors?: string[]
  isSaving: boolean
  onBack: () => void
  onConfirm: () => void | Promise<void>
}

export function ClassroomPreviewDialog({
  draft,
  excelFileName,
  studentCount,
  studentRows = [],
  normalizationNotices = [],
  errors = [],
  isSaving,
  onBack,
  onConfirm,
}: Props) {
  useModalAccessibility({
    isOpen: true,
    canClose: !isSaving,
    restoreFocus: false,
    onClose: onBack,
  })

  return (
    <div
      className="cls-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="classroom-preview-title"
      onClick={(event) => {
        if (!isSaving && event.target === event.currentTarget) onBack()
      }}
    >
      <div className="cls-modal is-wide">
        <div className="cls-modal-head is-butter">
          <div>
            <h3 id="classroom-preview-title">Xác nhận tạo lớp</h3>
            <p className="cls-modal-subtitle">
              Kiểm tra thông tin lớp học và danh sách tài khoản sẽ tạo trước khi ghi vào hệ thống.
            </p>
          </div>
          <button
            type="button"
            className="cls-modal-close"
            onClick={onBack}
            disabled={isSaving}
            aria-label="Quay lại biểu mẫu tạo lớp"
            title="Quay lại chỉnh sửa (Escape)"
          >
            <X size={18} />
          </button>
        </div>

        <div className="cls-modal-body">
          <dl className="adm-facts">
            <div>
              <dt>Tên lớp</dt>
              <dd>{draft.name.trim()}</dd>
            </div>
            <div>
              <dt>Khối lớp</dt>
              <dd>Khối {draft.gradeLevel}</dd>
            </div>
            <div>
              <dt>Năm học</dt>
              <dd>{draft.academicYear.trim()}</dd>
            </div>
            <div>
              <dt>Môn học</dt>
              <dd>Tự động thêm các môn đang hoạt động</dd>
            </div>
            <div>
              <dt>Danh sách học sinh</dt>
              <dd>
                {excelFileName ? (
                  <span className="cls-inline-file-tag">
                    <FileSpreadsheet size={15} />
                    <span>
                      {excelFileName} · {studentCount} học sinh
                    </span>
                  </span>
                ) : (
                  'Chưa nhập từ Excel'
                )}
              </dd>
            </div>
          </dl>

          {normalizationNotices.length > 0 && (
            <div className="adm-inline-note cls-inline-note-compact" role="status">
              <Check size={15} />
              <span>
                Đã chuẩn hóa {normalizationNotices.length} giá trị trong file Excel trước khi tạo tài khoản.
              </span>
            </div>
          )}

          {studentRows.length > 0 && (
            <div className="cls-preview-table-wrapper">
              <div className="cls-preview-table-head">
                <h4>Bản ghi sẽ được tạo ({studentRows.length} học sinh)</h4>
                <small>Đối chiếu giá trị sau chuẩn hóa với dữ liệu gốc</small>
              </div>
              <div className="cls-table-scroll">
                <table className="cls-table cls-preview-table is-tabular">
                  <thead>
                    <tr>
                      <th>Dòng</th>
                      <th>Họ và tên</th>
                      <th>Tên đăng nhập</th>
                      <th>Thông tin liên hệ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {studentRows.map((row) => (
                      <tr key={row.line}>
                        <td>
                          <span className="cls-row-num">{row.line}</span>
                        </td>
                        <td>
                          <div className="cls-preview-cell-primary">{row.fullName}</div>
                          {row.original?.fullName && (
                            <small className="cls-diff-original">Gốc: {row.original.fullName}</small>
                          )}
                        </td>
                        <td>
                          <code className="cls-username-pill">{row.username}</code>
                          {row.original?.username && (
                            <small className="cls-diff-original">Gốc: {row.original.username}</small>
                          )}
                        </td>
                        <td>
                          <div className="cls-contact-text">{row.contact}</div>
                          {row.original?.contact && (
                            <small className="cls-diff-original">Gốc: {row.original.contact}</small>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {errors.length > 0 && (
            <div className="adm-errors cls-inline-errors" role="alert">
              <strong>Không thể tạo lớp:</strong>
              <ul>
                {errors.map((error) => (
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
            onClick={onBack}
            disabled={isSaving}
          >
            Quay lại chỉnh sửa
          </button>
          <button
            type="button"
            className="cls-btn-submit"
            autoFocus
            onClick={() => void onConfirm()}
            disabled={isSaving}
          >
            <Check size={16} />
            <span>{isSaving ? 'Đang tạo...' : 'Xác nhận tạo lớp'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
