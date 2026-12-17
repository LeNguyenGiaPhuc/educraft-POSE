import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'
import type { TeacherStudentProgressResult } from '../../../lib/api/teacher/results'
import { formatVietnamDate } from '../../../lib/date/format'
import { teacherWorkspacePath } from '../../../lib/api/teacher/workspace'
import { EmptyState } from '../insights/TeacherUI'
import { formatPercentage } from '../insights/insightSemantics'
import { buildProgressPoints, type ProgressPoint } from './progressModel'
import './progress.css'

function resultPath(progress: TeacherStudentProgressResult, submissionId: string): string {
  const query = new URLSearchParams({
    tab: 'submissions',
    submissionId,
    submissionKind: 'EXERCISE',
  })
  return `${teacherWorkspacePath(progress.classroomSubject.classroom.id, progress.classroomSubject.id)}?${query.toString()}`
}

function ProgressTrendChart({ points }: { points: ProgressPoint[] }) {
  const width = 640
  const height = 220
  const padX = 48
  const padTop = 26
  const padBottom = 40
  const plotWidth = width - padX * 2
  const plotHeight = height - padTop - padBottom

  const coords = points.map((point, index) => {
    const x = points.length === 1
      ? padX + plotWidth / 2
      : padX + (index / (points.length - 1)) * plotWidth
    const pct = point.percentage === null ? 0 : Math.max(0, Math.min(100, point.percentage))
    const y = padTop + plotHeight - (pct / 100) * plotHeight
    return { point, x, y, pct: point.percentage === null ? null : Math.round(pct) }
  })

  const linePoints = coords.map((item) => `${item.x.toFixed(1)},${item.y.toFixed(1)}`).join(' ')
  const areaPoints = `${coords[0].x.toFixed(1)},${padTop + plotHeight} ${linePoints} ${coords[coords.length - 1].x.toFixed(1)},${padTop + plotHeight}`

  return (
    <div className="ti-trend-wrap">
      <svg
        className="ti-trend-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={points.map((point) => `${formatVietnamDate(point.occurredAt)}: ${formatPercentage(point.percentage)}`).join('; ')}
      >
        {[0, 50, 100].map((mark) => {
          const y = padTop + plotHeight - (mark / 100) * plotHeight
          return (
            <g key={mark}>
              <line x1={padX} y1={y} x2={width - padX} y2={y} className="ti-trend-grid" />
              <text x={padX - 10} y={y + 4} textAnchor="end" className="ti-trend-axis">{mark}%</text>
            </g>
          )
        })}
        <polygon points={areaPoints} className="ti-trend-area" />
        <polyline points={linePoints} className="ti-trend-line" fill="none" />
        {coords.map(({ point, x, y, pct }) => (
          <g key={point.id}>
            <circle
              cx={x}
              cy={y}
              r={7}
              className={`ti-trend-dot ${pct !== null && pct < 50 ? 'low' : ''} ${pct === null ? 'unavailable' : ''}`}
            />
            <text x={x} y={y - 13} textAnchor="middle" className="ti-trend-value">
              {formatPercentage(point.percentage)}
            </text>
            <text x={x} y={height - 12} textAnchor="middle" className="ti-trend-date">
              {formatVietnamDate(point.occurredAt).slice(0, 5)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  )
}

export function StudentProgress({ progress }: { progress: TeacherStudentProgressResult }) {
  const points = buildProgressPoints(progress)
  const validPercentages = points.map((point) => point.percentage).filter((value): value is number => value !== null)
  const averagePct = validPercentages.length > 0
    ? Math.round(validPercentages.reduce((sum, item) => sum + item, 0) / validPercentages.length)
    : null
  const difficultyCount = progress.lessons.filter((lesson) => lesson.hasDifficulty).length

  return (
    <div className="ti-stack">
      <section className="ti-card">
        <h2>Tiến độ bài được giao</h2>
        <p className="ti-muted">Tổng hợp từ các bài trắc nghiệm và tự luận đã chấm trong môn học này.</p>

        {points.length === 0 ? (
          <EmptyState
            title="Chưa có kết quả chấm hợp lệ"
            detail="Khi học sinh có bài trắc nghiệm hoặc tự luận đã chấm, điểm và xu hướng sẽ xuất hiện tại đây."
          />
        ) : points.length === 1 ? (
          <div className="ti-single-point">
            <div className="ti-single-score">
              <strong>{formatPercentage(points[0].percentage)}</strong>
              <span>{points[0].earnedPoints ?? '—'}/{points[0].maxPoints ?? '—'} điểm</span>
            </div>
            <div className="ti-single-copy">
              <strong>{points[0].lessonTitle}</strong>
              <p>Chấm ngày {formatVietnamDate(points[0].occurredAt)}. Cần từ 2 bài đã chấm trở lên để vẽ đường xu hướng.</p>
            </div>
            {points[0].exerciseSubmissionId && (
              <Link className="ti-button" to={resultPath(progress, points[0].exerciseSubmissionId)}>
                <span>Xem bài nộp</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            )}
          </div>
        ) : (
          <>
            <div className="ti-stats ti-margin-top">
              <div className="ti-stat">
                <strong>{points.length}</strong>
                <span>Bài tập đã chấm</span>
              </div>
              <div className="ti-stat">
                <strong>{formatPercentage(averagePct)}</strong>
                <span>Tỷ lệ điểm trung bình</span>
              </div>
              <div className="ti-stat">
                <strong>{difficultyCount}</strong>
                <span>Bài học cần chú ý</span>
              </div>
            </div>

            <ProgressTrendChart points={points} />

            <details className="ti-chart-details">
              <summary>Xem bảng số liệu theo thời gian</summary>
              <div className="ti-table-wrap ti-chart-data">
                <table className="ti-table">
                  <caption>Dữ liệu điểm đã chấm theo thứ tự thời gian</caption>
                  <thead>
                    <tr>
                      <th>Ngày</th>
                      <th>Bài học</th>
                      <th>Điểm</th>
                      <th>Tỷ lệ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {points.map((point) => (
                      <tr key={`table-${point.id}`}>
                        <td>{formatVietnamDate(point.occurredAt)}</td>
                        <td>{point.lessonTitle}</td>
                        <td>
                          {point.earnedPoints === null || point.maxPoints === null
                            ? 'Chưa có dữ liệu'
                            : `${point.earnedPoints}/${point.maxPoints}`}
                        </td>
                        <td>{formatPercentage(point.percentage)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        )}
      </section>

      {progress.lessons.length > 0 && (
        <section className="ti-card">
          <h2>Theo từng bài học</h2>
          <p className="ti-muted">Chỉ báo hỗ trợ dựa trên bài tập đã chấm để giáo viên kịp thời điều chỉnh bài giảng.</p>

          <div className="ti-lesson-cards">
            {progress.lessons.map((lesson) => (
              <article className="ti-lesson-card" key={lesson.lessonId}>
                <div className="ti-lesson-card-head">
                  <h3>{lesson.title}</h3>
                  <span className={`ti-chip ${lesson.hasDifficulty ? 'warn' : ''}`}>
                    {lesson.hasDifficulty ? 'Cần hỗ trợ thêm' : 'Đang tiến bộ'}
                  </span>
                </div>
                {lesson.results.length === 0 ? (
                  <p className="ti-muted">Chưa có bài chấm thuộc bài học này.</p>
                ) : (
                  <ul className="ti-lesson-result-list">
                    {lesson.results.map((result) => {
                      const summary = `${formatVietnamDate(result.occurredAt)} · ${result.earnedPoints ?? '—'}/${result.maxPoints ?? '—'} điểm · ${formatPercentage(result.percentage)}`
                      return (
                        <li key={result.id}>
                          {result.exerciseSubmissionId ? (
                            <Link className="ti-lesson-result-link" to={resultPath(progress, result.exerciseSubmissionId)}>
                              <span>{summary}</span>
                              <ArrowRight size={15} aria-hidden="true" />
                            </Link>
                          ) : (
                            <span className="ti-lesson-result-plain">{summary}</span>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
