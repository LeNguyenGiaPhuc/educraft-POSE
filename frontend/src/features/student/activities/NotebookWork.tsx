import { useState, type ChangeEvent } from 'react'
import type { StudentActivity } from '../../../lib/api/student'
import { studentApi } from '../../../lib/api/student'
import { formatVietnamDateTime } from '../../../lib/date/format'

type NotebookSubmission = NonNullable<NonNullable<StudentActivity['notebookCheck']>['periods'][number]['submissions'][number]>

const submissionStatusLabels: Record<string, string> = {
  CURRENT: 'Đang lưu tạm',
  LOCKED: 'Đã khóa chờ chấm',
  FINALIZED: 'Đã chốt đánh giá',
}

const criterionStatusLabels: Record<string, string> = {
  RECORDED: 'Đã ghi nhận',
  NEEDS_SUPPLEMENTATION: 'Cần bổ sung',
  UNDETERMINED: 'Chưa xác định',
}

export function NotebookWork({ readOnly, activity }: { readOnly: boolean; activity: StudentActivity }) {
  const notebook = activity.notebookCheck
  const period = notebook?.periods[0]
  const [submission, setSubmission] = useState<NotebookSubmission | null>(period?.submissions[0] ?? null)
  const [files, setFiles] = useState<File[]>([])
  const [mode, setMode] = useState<'append' | 'replace'>('append')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [now] = useState(() => Date.now())
  const periodOpen = Boolean(period && !period.closed_at && Date.parse(period.due_at) > now && activity.status === 'PUBLISHED')
  const editable = !readOnly && periodOpen && (!submission || submission.status === 'CURRENT')
  const criteria = notebook?.criteria ?? []

  function selectFiles(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? [])
    event.currentTarget.value = ''
    if (selected.length > 5 || selected.some((file) => !['image/jpeg', 'image/png'].includes(file.type) || file.size > 10 * 1024 * 1024)) {
      setMessage('Chọn tối đa 5 ảnh JPEG hoặc PNG, mỗi ảnh không quá 10MB.')
      return
    }
    setFiles(selected)
    setMessage('')
  }

  async function saveImages() {
    if (!files.length) {
      setMessage('Chọn ảnh trước khi lưu bài nộp.')
      return
    }
    setLoading(true)
    setMessage('')
    try {
      const saved = await studentApi.saveNotebookImages(activity.id, files, submission && mode === 'append' ? 'append' : 'replace')
      const refreshed = await studentApi.activities()
      const updatedActivity = refreshed.find((item) => item.id === activity.id)
      const updatedSubmission = updatedActivity?.notebookCheck?.periods[0]?.submissions[0]
      setSubmission(updatedSubmission ?? null)
      setFiles([])
      setConfirmDelete(false)
      setMessage(`Đã lưu ${saved.files.length} ảnh vào bài nộp.`)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thể lưu ảnh. Hãy thử lại.')
    } finally {
      setLoading(false)
    }
  }

  async function deleteSubmission() {
    if (!submission) return
    setLoading(true)
    setMessage('')
    try {
      await studentApi.deleteNotebookSubmission(submission.id)
      setSubmission(null)
      setFiles([])
      setConfirmDelete(false)
      setMessage('Đã xóa bài nộp hiện tại.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không thể xóa bài nộp.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="panel sa-work">
      <div className="sa-work-header">
        <div>
          <h2>{activity.title}</h2>
          <p className="student-muted">Giáo viên đánh giá theo từng tiêu chí bên dưới sau khi chốt.</p>
        </div>
        {period && <span className="student-badge muted">Hạn {formatVietnamDateTime(period.due_at)}</span>}
      </div>

      <div className="sa-criteria-box">
        <strong>Tiêu chí kiểm tra</strong>
        {criteria.length ? (
          <ul>{criteria.map((criterion) => <li key={criterion.id}>{criterion.content}</li>)}</ul>
        ) : (
          <p className="student-muted">Chưa có tiêu chí.</p>
        )}
      </div>

      {readOnly && <p className="student-notice">Lớp đã học chỉ được xem lại, không thể nộp hoặc sửa ảnh.</p>}
      {!periodOpen && <p className="student-notice">Đợt nộp đã đóng hoặc hết hạn; chỉ xem lại bài đã nộp.</p>}

      {submission ? (
        <div className="sa-image-list">
          <div className="sa-submission-head">
            <h3>{submission.status === 'CURRENT' ? 'Ảnh vở đã tải lên' : 'Bài nộp đã khóa'}</h3>
            <span className="student-badge muted">{submissionStatusLabels[submission.status] ?? 'Đã nộp'}</span>
          </div>
          <p className="student-muted">Cập nhật lúc {formatVietnamDateTime(submission.submitted_at)}</p>
          <ul>
            {submission.files.map((file) => (
              <li key={file.id}>
                <a href={`/api/v1/student/notebook-submissions/${submission.id}/files/${file.id}`} target="_blank" rel="noreferrer">
                  Ảnh {file.sort_order} · {file.mime_type === 'image/png' ? 'PNG' : 'JPEG'}
                </a>
              </li>
            ))}
          </ul>

          {submission.assessment && (
            <section className="sa-assessment-box">
              <strong>Kết quả giáo viên đã chốt</strong>
              <ul>
                {submission.assessment.results.map((result) => (
                  <li key={result.criterion.content}>
                    <span>{result.criterion.content}:</span>{' '}
                    <strong>{criterionStatusLabels[result.status] ?? 'Chưa xác định'}</strong>
                    {result.note ? ` · ${result.note}` : ''}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      ) : (
        <p className="student-notice">Em chưa nộp ảnh vở nào trong đợt này.</p>
      )}

      {editable && (
        <div className="student-stack">
          <label className="student-field">
            {submission ? 'Chọn ảnh để thêm hoặc thay thế' : 'Chọn ảnh chụp vở (tối đa 5 ảnh)'}
            <input type="file" accept="image/jpeg,image/png" multiple onChange={selectFiles} />
          </label>
          {submission && (
            <label className="student-field">
              Cách lưu
              <select value={mode} onChange={(event) => setMode(event.target.value as 'append' | 'replace')}>
                <option value="append">Thêm ảnh vào bài hiện tại</option>
                <option value="replace">Thay toàn bộ ảnh hiện tại</option>
              </select>
            </label>
          )}
          {files.length > 0 && (
            <p className="student-muted">
              Đã chọn {files.length} ảnh để {submission && mode === 'append' ? 'thêm vào' : 'thay thế'} bài nộp.
            </p>
          )}
          <div className="student-toolbar">
            <button type="button" className="student-action" onClick={saveImages} disabled={loading || !files.length}>
              {loading ? 'Đang lưu…' : 'Lưu bài nộp'}
            </button>
            {submission && !confirmDelete && (
              <button type="button" className="student-action secondary" onClick={() => setConfirmDelete(true)} disabled={loading}>
                Xóa bài nộp hiện tại
              </button>
            )}
            {submission && confirmDelete && (
              <div className="sa-confirm-delete" role="group" aria-label="Xác nhận xóa bài nộp">
                <span>Xóa toàn bộ ảnh đã tải?</span>
                <button type="button" className="student-action" onClick={deleteSubmission} disabled={loading}>
                  Xác nhận xóa
                </button>
                <button type="button" className="student-action secondary" onClick={() => setConfirmDelete(false)} disabled={loading}>
                  Hủy
                </button>
              </div>
            )}
          </div>
          <p className="student-muted">Hỗ trợ JPEG hoặc PNG, tối đa 5 ảnh và 10MB mỗi ảnh.</p>
        </div>
      )}
      {message && <p className="student-notice" role="status">{message}</p>}
    </section>
  )
}
