import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router'
import type { TeacherStatisticsResult } from '../../../lib/api/teacher/results'
import { createStatisticsSubmissionsPath } from './statisticsNavigation'

interface ExerciseQualityPanelProps {
  exercise: TeacherStatisticsResult['exercise']
  classroomId: string
  classroomSubjectId: string
  selectedActivityId: string
  selectedActivityKind?: 'EXERCISE' | 'NOTEBOOK_CHECK'
  trendMessage: string
}

export function ExerciseQualityPanel({
  exercise,
  classroomId,
  classroomSubjectId,
  selectedActivityId,
  selectedActivityKind,
  trendMessage,
}: ExerciseQualityPanelProps) {
  const quality = exercise.quality
  const qualityBands = [
    { label: 'Dưới 50%', count: quality.bands.under50, className: 'is-low' },
    { label: '50–79%', count: quality.bands.from50To79, className: 'is-middle' },
    { label: '80–100%', count: quality.bands.from80, className: 'is-high' },
  ]
  const recentQuality = quality.recentActivities

  return (
    <section className="ti-card ti-quality-card" aria-labelledby="exercise-quality-heading">
      <div className="ti-quality-intro">
        <h2 id="exercise-quality-heading">Chất lượng Quiz & tự luận</h2>
        <p>Điểm của các bài đã chấm được quy về cùng thang 100% để so sánh.</p>
      </div>
      {quality.averagePercent === null ? (
        <div className="ti-quality-empty">
          <strong>Chưa có kết quả để đánh giá</strong>
          <p>{selectedActivityKind === 'NOTEBOOK_CHECK' ? 'Phạm vi đang chọn là kiểm tra vở. Hãy chọn Quiz, tự luận hoặc tất cả hoạt động.' : 'Khi có bài Quiz hoặc tự luận được chấm, chất lượng của lớp sẽ hiện ở đây.'}</p>
        </div>
      ) : (
        <>
          <div className="ti-quality-lead">
            <div>
              <span>Điểm trung bình của các bài đã chấm</span>
              <strong>{quality.averagePercent.toFixed(0)}<small>%</small></strong>
              <p>Dựa trên {quality.gradedCount} bài đã chấm hợp lệ</p>
            </div>
            <div className="ti-quality-lead-note">
              <span>{exercise.activityCount} hoạt động</span>
              <strong>{exercise.submittedSubmissions}/{exercise.expectedSubmissions}</strong>
              <small>lượt đã nộp / cần nộp</small>
            </div>
          </div>

          <div className="ti-quality-section">
            <div className="ti-quality-section-heading"><h3>Phân bố kết quả</h3><span>{quality.gradedCount} bài</span></div>
            <div className="ti-quality-band-track" role="img" aria-label={`Dưới 50%: ${quality.bands.under50} bài; 50 đến 79%: ${quality.bands.from50To79} bài; 80 đến 100%: ${quality.bands.from80} bài`}>
              {qualityBands.map((band) => band.count > 0 && <span key={band.label} className={band.className} style={{ width: `${band.count / quality.gradedCount * 100}%` }} />)}
            </div>
            <div className="ti-quality-band-legend">
              {qualityBands.map((band) => <span key={band.label} className={band.className}><i aria-hidden="true" />{band.label}<strong>{band.count}</strong></span>)}
            </div>
          </div>

          <div className="ti-quality-section">
            <div className="ti-quality-section-heading"><h3>Qua các hoạt động gần đây</h3><span>Điểm TB · thang 100%</span></div>
            <div className="ti-quality-activity-list">
              {recentQuality.map((activity) => (
                <div className="ti-quality-activity" key={activity.id} title={activity.title}>
                  <div className="ti-quality-activity-label"><strong>{activity.title}</strong><small>{activity.exerciseType === 'QUIZ' ? 'Quiz' : 'Tự luận'} · {activity.gradedCount} bài đã chấm</small></div>
                  <div className="ti-quality-activity-meter" role="img" aria-label={`${activity.title}: ${activity.averagePercent.toFixed(0)}%`}><span style={{ width: `${activity.averagePercent}%` }} /></div>
                  <b>{activity.averagePercent.toFixed(0)}%</b>
                </div>
              ))}
            </div>
            <p className="ti-quality-trend">{trendMessage}</p>
          </div>

          {quality.lowestActivity && !selectedActivityId && quality.recentActivities.length > 1 && (
            <div className="ti-quality-followup">
              <span>Hoạt động nên xem lại</span>
              <strong>{quality.lowestActivity.title}</strong>
              <p>Trung bình {quality.lowestActivity.averagePercent.toFixed(0)}% từ {quality.lowestActivity.gradedCount} bài đã chấm.</p>
              <Link to={createStatisticsSubmissionsPath(classroomId, classroomSubjectId, quality.lowestActivity.id, 'EXERCISE')}>
                Xem bài nộp <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
          )}
        </>
      )}
      <div className="ti-quality-status" aria-label="Trạng thái chấm bài">
        <span>Đã chấm {exercise.gradedSubmissions}</span>
        <span>Đang chấm {exercise.pendingSubmissions}</span>
        <span>Cần xử lý lại {exercise.failedSubmissions}</span>
      </div>
    </section>
  )
}
