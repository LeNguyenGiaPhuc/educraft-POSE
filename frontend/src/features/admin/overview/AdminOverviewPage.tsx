import { useEffect, useState } from 'react'
import { ArrowRight, RotateCcw } from 'lucide-react'
import { Link } from 'react-router'
import { ApiError } from '../../../lib/api/client'
import { adminDashboardApi, type AdminDashboardSummary } from '../../../lib/api/adminDashboard'
import adminIllustration from '../../../assets/educraft/illustrations/admin-overview.webp'

const numberFormat = new Intl.NumberFormat('vi-VN')

function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'Không thể tải tổng quan quản trị.'
}

export function AdminOverviewPage() {
  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false

    adminDashboardApi.getSummary()
      .then((data) => {
        if (!cancelled) setSummary(data)
      })
      .catch((error) => {
        if (!cancelled) setLoadError(errorMessage(error))
      })

    return () => {
      cancelled = true
    }
  }, [reloadKey])

  function retry() {
    setSummary(null)
    setLoadError('')
    setReloadKey((value) => value + 1)
  }

  return (
    <div className="page-content admin-overview">
      <section className="admin-overview-hero" aria-labelledby="admin-overview-title">
        <div className="admin-overview-hero-copy">
          <h1 id="admin-overview-title">Không gian quản trị</h1>
          <p>Theo dõi lớp học và xử lý những việc cần chú ý.</p>
          <Link className="admin-overview-hero-action" to="/admin/classrooms">Quản lý lớp học <ArrowRight size={18} aria-hidden="true" /></Link>
        </div>
        <img src={adminIllustration} alt="" aria-hidden="true" fetchPriority="high" />
      </section>

      {!summary && !loadError && <AdminOverviewLoading />}
      {loadError && <AdminOverviewError message={loadError} onRetry={retry} />}
      {summary && !loadError && <AdminOverviewContent summary={summary} />}
    </div>
  )
}

function AdminOverviewLoading() {
  return <div className="admin-overview-loading" role="status" aria-live="polite">
    <p>Đang tải tổng quan...</p>
    <div className="admin-overview-loading-grid" aria-hidden="true"><span /><span /><span /></div>
  </div>
}

export function AdminOverviewError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <section className="admin-overview-error" role="alert">
    <h2>Không thể tải tổng quan</h2>
    <p>{message}</p>
    <button type="button" onClick={onRetry}><RotateCcw size={17} aria-hidden="true" /> Thử lại</button>
  </section>
}

export function AdminOverviewContent({ summary }: { summary: AdminDashboardSummary }) {
  const hasUnassignedSubjects = summary.unassignedActiveSubjects > 0
  const hasInactiveAccounts = summary.accounts.inactiveAccounts > 0

  return <div className="admin-overview-data">
    <section className="admin-overview-metrics" aria-label="Số liệu vận hành">
      <MetricCard
        to="/admin/classrooms"
        title="Lớp đang hoạt động"
        value={summary.classrooms.active}
        detail={`${numberFormat.format(summary.classrooms.archived)} lớp đã lưu trữ`}
        tone="lavender"
      />
      <MetricCard
        to="/admin/accounts"
        title="Giáo viên hoạt động"
        value={summary.accounts.activeTeachers}
        detail={`${numberFormat.format(summary.accounts.activeStudents)} học sinh hoạt động`}
        tone="matcha"
      />
      <MetricCard
        to="/admin/subjects"
        title="Môn học hoạt động"
        value={summary.subjects.active}
        detail={`${numberFormat.format(summary.subjects.inactive)} môn tạm ngưng`}
        tone="butter"
      />
    </section>

    <section className="admin-overview-attention" aria-labelledby="admin-attention-title">
      <div className="admin-overview-attention-head">
        <h2 id="admin-attention-title">Cần xử lý</h2>
        <p>Hai nhóm việc cần kiểm tra trong hệ thống.</p>
      </div>
      {hasUnassignedSubjects || hasInactiveAccounts ? <div className="admin-overview-attention-list">
        {hasUnassignedSubjects && <Link className="admin-overview-attention-item" to="/admin/classrooms">
          <span className="admin-overview-attention-count">{numberFormat.format(summary.unassignedActiveSubjects)} lớp–môn</span>
          <span className="admin-overview-attention-copy"><strong>Phân công còn thiếu</strong><small>Mở lớp học để phân công giáo viên cho từng môn.</small></span>
          <ArrowRight size={18} aria-hidden="true" />
        </Link>}
        {hasInactiveAccounts && <Link className="admin-overview-attention-item" to="/admin/accounts">
          <span className="admin-overview-attention-count">{numberFormat.format(summary.accounts.inactiveAccounts)} tài khoản</span>
          <span className="admin-overview-attention-copy"><strong>Tài khoản đang tắt</strong><small>Kiểm tra trạng thái trong danh sách tài khoản.</small></span>
          <ArrowRight size={18} aria-hidden="true" />
        </Link>}
      </div> : <p className="admin-overview-attention-empty">Chưa có việc cần xử lý từ hai nhóm này.</p>}
    </section>
  </div>
}

function MetricCard({ to, title, value, detail, tone }: { to: string; title: string; value: number; detail: string; tone: string }) {
  return <Link className={`admin-overview-metric is-${tone}`} to={to}>
    <span className="admin-overview-metric-main"><strong>{numberFormat.format(value)}</strong><span>{title}</span></span>
    <span className="admin-overview-metric-foot"><small>{detail}</small><ArrowRight size={18} aria-hidden="true" /></span>
  </Link>
}
