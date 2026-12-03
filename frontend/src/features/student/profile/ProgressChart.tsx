import { useId, useState } from 'react'
import { Link } from 'react-router'
import { formatVietnamDate, formatVietnamDateTime } from '../../../lib/date/format'
import { latestChartEntries, type ProfilePointEntry } from './profileHelpers'

export type ProgressChartEntry = ProfilePointEntry & { title: string; typeLabel: string }

export function ProgressChart({ entries }: { entries: ProgressChartEntry[] }) {
  const chartId = useId()
  const latest = latestChartEntries(entries)
  const [selectedId, setSelectedId] = useState('')
  const selected = latest.find(entry => entry.id === selectedId) ?? latest[latest.length - 1]
  if (!selected) return null
  const points = latest.map((entry, index) => ({ entry, x: latest.length === 1 ? 50 : 4 + index / (latest.length - 1) * 92, y: 100 - entry.scorePercent }))
  return <figure className="profile-chart" aria-labelledby={`${chartId}-caption`}>
    <figcaption id={`${chartId}-caption`}><strong>Điểm quy đổi theo phần trăm</strong><span>{latest.length}/{entries.length} kết quả{entries.length > 10 ? ' gần nhất sau lọc' : ' sau lọc'}</span></figcaption>
    <div className="profile-chart-body">
      <div className="profile-chart-axis" aria-hidden="true">{[100,75,50,25,0].map(value => <span key={value}>{value}%</span>)}</div>
      <div className="profile-chart-plot">
        <div className="profile-chart-grid" aria-hidden="true">{[0,25,50,75,100].map(value => <span key={value} style={{ top: `${value}%` }} />)}</div>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{points.length > 1 && <polyline points={points.map(point => `${point.x},${point.y}`).join(' ')} />}</svg>
        {points.map((point, index) => <button key={point.entry.id} type="button" className="profile-chart-point" style={{ left: `${point.x}%`, top: `${point.y}%` }} aria-label={`Mốc ${index + 1}: ${point.entry.lessonTitle}, ${point.entry.scorePercent.toFixed(1)}%`} aria-pressed={selected.id === point.entry.id} aria-describedby={`${chartId}-detail`} onFocus={() => setSelectedId(point.entry.id)} onMouseEnter={() => setSelectedId(point.entry.id)} onClick={() => setSelectedId(point.entry.id)}><span /></button>)}
      </div>
    </div>
    <div className="profile-chart-x"><span>{formatVietnamDate(latest[0].occurredAt)}</span><span>Theo thứ tự ghi nhận</span><span>{latest.length > 1 ? formatVietnamDate(latest[latest.length - 1].occurredAt) : ''}</span></div>
    <div id={`${chartId}-detail`} className="profile-chart-detail" aria-live="polite">
      <div><strong>{selected.title} · {selected.lessonTitle}</strong><span>{selected.typeLabel} · {formatVietnamDateTime(selected.occurredAt)}</span></div>
      <strong>{selected.earnedPoints}/{selected.maxPoints} · {selected.scorePercent.toFixed(1)}%</strong>
      {selected.reviewPath && <Link className="student-source" to={selected.reviewPath}>Xem bài</Link>}
    </div>
  </figure>
}
