import { useEffect, useState, type ReactNode } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { ModalShell } from '../../../design-system/ModalShell'
import { studentApi, type StudentSourceView } from '../../../lib/api/student'
import './source.css'

export function StudentSourceLink({ segmentId, children, className = 'student-source' }: { segmentId: string; children: ReactNode; className?: string }) {
  const location = useLocation()
  const query = new URLSearchParams(location.search)
  query.set('citation', segmentId)
  return <Link className={className} preventScrollReset to={`${location.pathname}?${query}${location.hash}`}>{children}</Link>
}

function SourceContent({ segmentId, onClose }: { segmentId: string; onClose: () => void }) {
  const [source, setSource] = useState<StudentSourceView | null>(null)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  const [downloading, setDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState('')
  useEffect(() => {
    let active = true
    studentApi.source(segmentId).then((data) => {
      if (active) {
        setSource(data)
        setError('')
      }
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Không thể mở nguồn học liệu.')
    })
    return () => { active = false }
  }, [segmentId, version])

  async function download() {
    if (downloading) return
    setDownloading(true)
    setDownloadError('')
    try {
      const file = await studentApi.downloadSource(segmentId)
      const url = URL.createObjectURL(file.blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = file.fileName ?? source?.material.name ?? 'hoc-lieu'
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (reason) {
      setDownloadError(reason instanceof Error ? reason.message : 'Không thể tải tệp nguồn.')
    } finally {
      setDownloading(false)
    }
  }

  function retry() {
    setError('')
    setVersion((value) => value + 1)
  }

  return <StudentSourceDialogView source={source} error={error} downloading={downloading} downloadError={downloadError} onRetry={retry} onDownload={() => void download()} onClose={onClose} />
}

type SourceDialogViewProps = {
  source: StudentSourceView | null
  error: string
  downloading: boolean
  downloadError: string
  onRetry: () => void
  onDownload: () => void
  onClose: () => void
}

export function StudentSourceDialogView({ source, error, downloading, downloadError, onRetry, onDownload, onClose }: SourceDialogViewProps) {
  return <ModalShell open title="Nguồn học liệu" onClose={onClose}>
    <div className="student-source-dialog" onKeyDownCapture={(event) => { if (event.key === 'Escape') event.stopPropagation() }}>
      {!source && !error && <p role="status">Đang tải nguồn học liệu…</p>}
      {error && <div role="alert">
        <p>{error}</p>
        <button type="button" className="student-secondary-action" onClick={onRetry}>Thử lại</button>
      </div>}
      {source && <>
        <h3>{source.material.name}</h3>
        <p>{source.lesson.title} · Phiên bản {source.version.number} · {source.position.label}</p>
        <blockquote>{source.content}</blockquote>
        <button type="button" className="student-action secondary" disabled={downloading} onClick={onDownload}>
          {downloading ? 'Đang tải…' : 'Tải bản nguồn này'}
        </button>
        {downloadError && <p role="alert">{downloadError}</p>}
      </>}
    </div>
  </ModalShell>
}

export function StudentSourceDialog() {
  const [params, setParams] = useSearchParams()
  const segmentId = params.get('citation')
  if (!segmentId) return null
  function close() {
    setParams((current) => {
      const next = new URLSearchParams(current)
      next.delete('citation')
      return next
    }, { replace: true, preventScrollReset: true })
  }
  return <SourceContent key={segmentId} segmentId={segmentId} onClose={close} />
}
