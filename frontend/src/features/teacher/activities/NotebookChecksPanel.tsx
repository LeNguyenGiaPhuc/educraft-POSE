import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Archive, ArrowLeft, CalendarPlus, Eye, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { Link } from 'react-router'
import { ApiError } from '../../../lib/api/client'
import { formatVietnamDateTime } from '../../../lib/date/format'
import {
  teacherNotebookChecksApi,
  type TeacherNotebookCheckDetail,
  type TeacherNotebookCheckStatus,
  type TeacherNotebookPeriod,
  type TeacherNotebookSubmissionSummary,
} from '../../../lib/api/teacher/notebookChecks'
import { NotebookCheckForm } from './NotebookCheckForm'
import { NotebookSubmissionReviewPanel } from './NotebookSubmissionReviewPanel'
import { TeacherEmptyState } from '../components/TeacherEmptyState'
import { getNotebookSelection, hasOpenNotebookPeriod, submissionStatusLabel } from './notebookReviewState'
import { notebookCheckCalendarPath } from '../schedule/calendarLinks'

type Props = {
  classroomSubjectId: string
  readOnly: boolean
}

export function canDeleteNotebookCheck(activity: Pick<TeacherNotebookCheckDetail, 'status' | 'criteriaLockedAt'>): boolean {
  return activity.criteriaLockedAt === null
}

const statusLabels: Record<TeacherNotebookCheckStatus, string> = {
  DRAFT: 'Bản nháp',
  PUBLISHED: 'Đang mở',
  CLOSED: 'Đã đóng',
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  return 'Không thể hoàn tất thao tác. Hãy thử lại.'
}

function toIso(value: string): string {
  return new Date(value).toISOString()
}

async function openPrivateFile(download: () => Promise<{ blob: Blob }>) {
  const result = await download()
  const url = URL.createObjectURL(result.blob)
  window.open(url, '_blank', 'noopener,noreferrer')
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export function NotebookChecksPanel({ classroomSubjectId, readOnly }: Props) {
  const [checks, setChecks] = useState<Awaited<ReturnType<typeof teacherNotebookChecksApi.list>>>([])
  const [detail, setDetail] = useState<TeacherNotebookCheckDetail | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<TeacherNotebookCheckStatus | ''>('')

  const loadList = useCallback(async () => {
    setIsLoading(true)
    setError('')
    try {
      setChecks(await teacherNotebookChecksApi.list(classroomSubjectId))
    } catch (loadError) {
      setError(errorMessage(loadError))
    } finally {
      setIsLoading(false)
    }
  }, [classroomSubjectId])

  useEffect(() => {
    void loadList()
  }, [loadList])

  const visibleChecks = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase('vi')
    return checks.filter((check) => {
      if (status && check.status !== status) return false
      return !normalizedSearch || check.title.toLocaleLowerCase('vi').includes(normalizedSearch)
    })
  }, [checks, search, status])

  async function openDetail(id: string) {
    setError('')
    try {
      setDetail(await teacherNotebookChecksApi.getDetail(id))
      setShowForm(false)
    } catch (detailError) {
      setError(errorMessage(detailError))
    }
  }

  async function saveForm(input: { title: string; description: string; dueAt: string | null; closesAt: string | null; criteria: Array<{ content: string }>; files: File[] }) {
    setIsSaving(true)
    setError('')
    setNotice('')
    try {
      if (!detail) {
        if (!input.dueAt) throw new Error('Cần chọn hạn nộp cho đợt đầu tiên.')
        const published = await teacherNotebookChecksApi.createAndPublish(classroomSubjectId, {
          title: input.title,
          description: input.description,
          dueAt: input.dueAt,
          criteria: input.criteria,
          files: input.files,
        })
        setDetail(published)
        setShowForm(false)
        setNotice('Đã tạo và công bố kiểm tra vở.')
        await loadList()
        return
      }

      let saved = await teacherNotebookChecksApi.update(detail.id, {
            title: input.title,
            description: input.description,
            closesAt: input.closesAt,
          })

      if (input.criteria.length > 0 && !saved.criteriaLockedAt) {
        saved = await teacherNotebookChecksApi.putCriteria(saved.id, input.criteria)
      }
      for (const file of input.files) {
        await teacherNotebookChecksApi.uploadReferenceFile(saved.id, file)
      }

      const refreshed = await teacherNotebookChecksApi.getDetail(saved.id)
      setDetail(refreshed)
      setShowForm(false)
      setNotice('Đã lưu kiểm tra vở.')
      await loadList()
    } catch (saveError) {
      setError(errorMessage(saveError))
    } finally {
      setIsSaving(false)
    }
  }

  async function publish() {
    if (!detail) return
    setIsSaving(true)
    setError('')
    try {
      setDetail(await teacherNotebookChecksApi.publish(detail.id))
      setNotice('Đã công bố kiểm tra vở.')
      await loadList()
    } catch (publishError) {
      setError(errorMessage(publishError))
    } finally {
      setIsSaving(false)
    }
  }

  async function remove() {
    if (!detail || !window.confirm(`Xóa hoạt động “${detail.title}”?`)) return
    setIsSaving(true)
    setError('')
    try {
      await teacherNotebookChecksApi.remove(detail.id)
      setDetail(null)
      setNotice('Đã xóa kiểm tra vở.')
      await loadList()
    } catch (removeError) {
      setError(errorMessage(removeError))
    } finally {
      setIsSaving(false)
    }
  }

  if (isLoading) return <section className="panel tn-panel"><p>Đang tải kiểm tra vở...</p></section>

  if (showForm) {
    return (
      <section className="panel tn-panel">
        <button type="button" className="ta-back" onClick={() => setShowForm(false)}><ArrowLeft size={15} /> Danh sách kiểm tra vở</button>
        <div className="ta-editor-head"><span className="ta-step">KIỂM TRA VỞ</span><h2>{detail ? 'Sửa kiểm tra vở' : 'Tạo kiểm tra vở'}</h2><p>{detail ? 'Cập nhật thông tin được phép trước khi tiêu chí bị khóa.' : 'Thêm ảnh mẫu, kiểm tra tiêu chí rồi tạo và công bố hoạt động.'}</p></div>
        <NotebookCheckForm classroomSubjectId={classroomSubjectId} activity={detail ?? undefined} isSaving={isSaving} onCancel={() => setShowForm(false)} onSave={saveForm} />
      </section>
    )
  }

  if (!detail) {
    return (
      <section className="panel tn-panel">
        <div className="tn-panel-heading"><div><h2>Kiểm tra vở</h2><p>{checks.length} hoạt động · Ảnh mẫu và tiêu chí theo từng đợt nộp</p></div>{!readOnly && <button type="button" className="ta-primary" onClick={() => setShowForm(true)}><Plus size={15} /> Tạo kiểm tra vở</button>}</div>
        <div className="ta-history-filters"><label>Tìm hoạt động<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tên kiểm tra vở" /></label><label>Trạng thái<select value={status} onChange={(event) => setStatus(event.target.value as TeacherNotebookCheckStatus | '')}><option value="">Tất cả</option><option value="DRAFT">Bản nháp</option><option value="PUBLISHED">Đang mở</option><option value="CLOSED">Đã đóng</option></select></label></div>
        {error && <p className="ta-error" role="alert">{error} <button type="button" className="ta-secondary" onClick={() => void loadList()}><RotateCcw size={13} /> Thử lại</button></p>}
        {notice && <p className="ta-success" role="status">{notice}</p>}
        {visibleChecks.length === 0 ? <TeacherEmptyState tone={checks.length === 0 ? 'empty' : 'filtered'} title={checks.length === 0 ? 'Chưa có kiểm tra vở' : 'Không tìm thấy kiểm tra vở'} description={checks.length === 0 ? (readOnly ? 'Lớp lưu trữ chưa có dữ liệu kiểm tra vở.' : 'Tạo hoạt động đầu tiên với ảnh mẫu và tiêu chí nội dung.') : 'Thử đổi từ khóa hoặc bộ lọc trạng thái.'} /> : <div className="tn-list">{visibleChecks.map((check) => <button type="button" className="tn-list-row" key={check.id} onClick={() => void openDetail(check.id)}><span className="tn-list-copy"><strong>{check.title}</strong><small>{check.criteriaCount} tiêu chí <span aria-hidden="true">·</span> {check.referenceCount} ảnh mẫu <span aria-hidden="true">·</span> {check.periodCount} đợt nộp</small></span><span className={`ta-status ${check.status === 'CLOSED' ? 'closed' : ''}`}>{statusLabels[check.status]}</span><span className="tn-list-action">Xem <Eye aria-hidden="true" size={16} /></span></button>)}</div>}
      </section>
    )
  }

  return <NotebookCheckDetail detail={detail} readOnly={readOnly} isSaving={isSaving} notice={notice} error={error} onBack={() => setDetail(null)} onEdit={() => setShowForm(true)} onPublish={() => void publish()} onDelete={() => void remove()} onRefresh={(next) => setDetail(next)} />
}

function NotebookCheckDetail({ detail, readOnly, isSaving, notice, error, onBack, onEdit, onPublish, onDelete, onRefresh }: {
  detail: TeacherNotebookCheckDetail
  readOnly: boolean
  isSaving: boolean
  notice: string
  error: string
  onBack: () => void
  onEdit: () => void
  onPublish: () => void
  onDelete: () => void
  onRefresh: (detail: TeacherNotebookCheckDetail) => void
}) {
  const [periods, setPeriods] = useState<TeacherNotebookPeriod[]>(detail.periods)
  const [selectedPeriodId, setSelectedPeriodId] = useState(() => getNotebookSelection(detail.periods, '').periodId)
  const selectedPeriodIdRef = useRef(selectedPeriodId)
  const [submissions, setSubmissions] = useState<TeacherNotebookSubmissionSummary[]>([])
  const [selectedSubmissionId, setSelectedSubmissionId] = useState('')
  const [dueAt, setDueAt] = useState('')
  const [periodError, setPeriodError] = useState('')
  const [fileError, setFileError] = useState('')
  const hasOpenPeriod = hasOpenNotebookPeriod(periods)
  const selectedPeriod = periods.find((period) => period.id === selectedPeriodId)

  useEffect(() => {
    setPeriods(detail.periods)
    const nextSelection = getNotebookSelection(detail.periods, selectedPeriodIdRef.current)
    selectedPeriodIdRef.current = nextSelection.periodId
    setSelectedPeriodId(nextSelection.periodId)
    setSelectedSubmissionId(nextSelection.submissionId)
    setSubmissions([])
    setPeriodError('')
  }, [detail])

  useEffect(() => {
    if (!selectedPeriodId) {
      setSubmissions([])
      return
    }
    let cancelled = false
    setSubmissions([])
    setPeriodError('')
    teacherNotebookChecksApi.listSubmissions(selectedPeriodId)
      .then((nextSubmissions) => {
        if (!cancelled) setSubmissions(nextSubmissions)
      })
      .catch((loadError) => {
        if (!cancelled) setPeriodError(errorMessage(loadError))
      })
    return () => {
      cancelled = true
    }
  }, [detail, selectedPeriodId])

  async function createPeriod() {
    if (!dueAt) {
      setPeriodError('Chọn hạn đóng đợt nộp.')
      return
    }
    try {
      const period = await teacherNotebookChecksApi.createPeriod(detail.id, toIso(dueAt))
      setPeriods((current) => [...current, period])
      selectedPeriodIdRef.current = period.id
      setSelectedPeriodId(period.id)
      setSelectedSubmissionId('')
      setSubmissions([])
      setDueAt('')
      setPeriodError('')
    } catch (createError) {
      setPeriodError(errorMessage(createError))
    }
  }

  async function closePeriod(period: TeacherNotebookPeriod) {
    try {
      const closed = await teacherNotebookChecksApi.closePeriod(period.id)
      setPeriods((current) => current.map((item) => item.id === closed.id ? closed : item))
      if (selectedPeriodIdRef.current === closed.id) {
        setSubmissions((current) => current.map((submission) =>
          submission.status === 'CURRENT' ? { ...submission, status: 'LOCKED' } : submission
        ))
      }
      setPeriodError('')
    } catch (closeError) {
      setPeriodError(errorMessage(closeError))
    }
  }

  async function openReferenceFile(fileId: string) {
    try {
      await openPrivateFile(() => teacherNotebookChecksApi.downloadReferenceFile(detail.id, fileId))
      setFileError('')
    } catch (openError) {
      setFileError(errorMessage(openError))
    }
  }

  async function deleteReferenceFile(fileId: string) {
    if (!window.confirm('Xóa ảnh vở mẫu này?')) return
    try {
      await teacherNotebookChecksApi.deleteReferenceFile(detail.id, fileId)
      onRefresh(await teacherNotebookChecksApi.getDetail(detail.id))
      setFileError('')
    } catch (deleteError) {
      setFileError(errorMessage(deleteError))
    }
  }

  return (
    <section className="panel tn-panel">
      <button type="button" className="ta-back" onClick={onBack}><ArrowLeft size={15} /> Danh sách kiểm tra vở</button>
      <div className="tn-panel-heading"><div><h2>{detail.title}</h2>{detail.description && <p>{detail.description}</p>}<p><strong>{statusLabels[detail.status]}</strong> · {detail.criteria.length} tiêu chí · {detail.referenceFiles.length} ảnh mẫu</p></div><div className="ta-actions">{detail.status !== 'DRAFT' && <Link className="ta-secondary" to={notebookCheckCalendarPath({ classroomSubjectId: detail.classroomSubjectId, activityId: detail.id, title: detail.title, details: detail.description })}>Thêm vào lịch</Link>}{!readOnly && <><button type="button" className="ta-secondary" onClick={onEdit} disabled={isSaving || !canDeleteNotebookCheck(detail)}>Sửa</button>{detail.status === 'DRAFT' && <button type="button" className="ta-primary" onClick={onPublish} disabled={isSaving}>Công bố</button>}{canDeleteNotebookCheck(detail) && <button type="button" className="ta-delete-btn" onClick={onDelete} disabled={isSaving}><Trash2 size={14} /> Xóa</button>}</>}</div></div>
      {readOnly && <div className="ta-readonly"><Archive size={16} /> Lớp đã lưu trữ. Chỉ xem dữ liệu Notebook.</div>}
      {notice && <p className="ta-success" role="status">{notice}</p>}
      {error && <p className="ta-error" role="alert">{error}</p>}

      <div className="tn-detail-grid">
        <section className="tn-section"><h3>Tiêu chí</h3><ol className="tn-criteria-readonly">{detail.criteria.map((criterion) => <li key={criterion.id}>{criterion.content}</li>)}</ol></section>
        <section className="tn-section"><h3>Ảnh vở mẫu</h3><p className="tn-help">{detail.referenceFiles.length} ảnh đã tải lên.</p>{fileError && <p className="ta-error" role="alert">{fileError}</p>}<ul className="tn-file-list">{detail.referenceFiles.map((file) => <li key={file.id}><span>Ảnh {file.sortOrder} · {file.mimeType} · {(file.byteSize / 1024 / 1024).toFixed(2)}MB</span><span className="tn-file-actions"><button type="button" className="ta-secondary" onClick={() => void openReferenceFile(file.id)}>Mở ảnh</button>{!readOnly && !detail.criteriaLockedAt && <button type="button" className="ta-delete-btn" onClick={() => void deleteReferenceFile(file.id)}>Xóa</button>}</span></li>)}</ul></section>
      </div>

      <section className="tn-section" id="tn-periods"><div className="tn-section-heading"><div><h3>Đợt nộp</h3><p className="tn-help">Mỗi hoạt động chỉ có một đợt đang mở.</p></div>{!readOnly && detail.status === 'PUBLISHED' && !hasOpenPeriod && <div className="tn-period-create"><input aria-label="Hạn đóng đợt nộp" type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.target.value)} /><button type="button" className="ta-secondary" onClick={() => void createPeriod()}><CalendarPlus size={14} /> Tạo đợt</button></div>}</div>{hasOpenPeriod && !readOnly && <p className="tn-help">Hãy đóng đợt hiện tại trước khi tạo đợt mới.</p>}{periodError && <p className="ta-error" role="alert">{periodError}</p>}{periods.length === 0 ? <p className="tn-empty">Chưa có đợt nộp.</p> : <div className="tn-period-list">{periods.map((period) => <div className={`tn-period-row ${selectedPeriodId === period.id ? 'is-selected' : ''}`} key={period.id}><button type="button" onClick={() => { selectedPeriodIdRef.current = period.id; setSelectedPeriodId(period.id); setSelectedSubmissionId(''); setSubmissions([]); setPeriodError('') }}><strong>Đợt {period.periodNo}</strong><span>Hạn {formatVietnamDateTime(period.dueAt)} · {period.submissionCount} bài nộp · {period.closedAt ? 'Đã đóng' : 'Đang mở'}</span></button>{!readOnly && !period.closedAt && <button type="button" className="ta-secondary" onClick={() => void closePeriod(period)}>Đóng đợt</button>}</div>)}</div>}</section>

      {selectedPeriodId && <section className="tn-section"><div className="tn-section-heading"><h3>Bài nộp trong đợt</h3><strong>{submissions.length} bài</strong></div>{submissions.length === 0 ? <p className="tn-empty">Chưa có bài nộp trong đợt này.</p> : <div className="tn-submission-list">{submissions.map((submission) => <button type="button" key={submission.id} className={`tn-submission-row ${selectedSubmissionId === submission.id ? 'is-selected' : ''}`} onClick={() => setSelectedSubmissionId(submission.id)}><span><strong>{submission.studentName}</strong><small>{submission.files.length} ảnh · {submissionStatusLabel(submission.status)} · {submission.processingStatus === 'PROCESSED' ? 'Đã có gợi ý AI' : submission.processingStatus === 'FAILED' ? 'AI cần thử lại' : 'AI đang xử lý'}</small></span><Eye size={15} aria-hidden="true" /></button>)}</div>}</section>}
      {selectedSubmissionId && <NotebookSubmissionReviewPanel submissionId={selectedSubmissionId} readOnly={readOnly} periodClosed={Boolean(selectedPeriod?.closedAt)} onFinalized={() => { void teacherNotebookChecksApi.getDetail(detail.id).then(onRefresh) }} />}
    </section>
  )
}
