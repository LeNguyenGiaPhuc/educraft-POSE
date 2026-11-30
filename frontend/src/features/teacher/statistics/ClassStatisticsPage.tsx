import { useEffect, useState } from 'react'
import { AlertCircle, ArrowRight, RotateCcw } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router'
import { ApiError } from '../../../lib/api/client'
import { teacherActivitiesApi } from '../../../lib/api/teacher/activities'
import { teacherNotebookChecksApi, type TeacherNotebookPeriod } from '../../../lib/api/teacher/notebookChecks'
import { teacherResultsApi, type TeacherStatisticsResult } from '../../../lib/api/teacher/results'
import type { TeacherSubjectStudent } from '../../../lib/api/teacher/types'
import { teacherWorkspaceApi, teacherWorkspacePath } from '../../../lib/api/teacher/workspace'
import { TeacherBackButton } from '../components/TeacherBackButton'
import { EmptyState } from '../insights/TeacherUI'
import { formatRate } from '../insights/insightSemantics'
import { getEligibleStatisticsActivities, getStatisticsActivityId, getStatisticsPeriodId, type StatisticsActivityOption } from './statisticsFilters'
import { createStatisticsSubmissionsPath } from './statisticsNavigation'

function statisticsError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 403) return 'Bạn không còn quyền xem thống kê của môn học này.'
    if (error.status === 404) return 'Không tìm thấy môn học cần thống kê.'
    return error.message
  }
  return 'Không thể tải thống kê. Hãy thử lại.'
}

export function ClassStatisticsPage({ classroomSubjectId, embedded = false }: { classroomSubjectId?: string; embedded?: boolean }) {
  const route = useParams()
  const [params, setParams] = useSearchParams()
  const subjectId = classroomSubjectId ?? route.classroomSubjectId ?? params.get('classroomSubjectId') ?? ''
  const requestedActivityId = params.get('statisticsActivityId') ?? ''
  const requestedPeriodId = params.get('statisticsPeriodId') ?? ''
  const [statistics, setStatistics] = useState<TeacherStatisticsResult | null>(null)
  const [students, setStudents] = useState<TeacherSubjectStudent[]>([])
  const [activityOptions, setActivityOptions] = useState<StatisticsActivityOption[]>([])
  const [notebookPeriods, setNotebookPeriods] = useState<TeacherNotebookPeriod[]>([])
  const [periodsActivityId, setPeriodsActivityId] = useState('')
  const [loadedScope, setLoadedScope] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const scopeKey = `${subjectId}:${reloadKey}`
  const selectedActivityId = getStatisticsActivityId(requestedActivityId, activityOptions)
  const selectedActivity = activityOptions.find((item) => item.id === selectedActivityId)
  const selectedActivityKind = selectedActivity?.kind
  const selectedPeriodId = getStatisticsPeriodId(requestedPeriodId, notebookPeriods)

  useEffect(() => {
    if (!subjectId) {
      setActivityOptions([])
      setNotebookPeriods([])
      setPeriodsActivityId('')
      setStudents([])
      setStatistics(null)
      setLoadedScope('')
      setIsLoading(false)
      return
    }
    let cancelled = false
    setIsLoading(true)
    setLoadError('')
    Promise.all([
      teacherActivitiesApi.list(subjectId),
      teacherNotebookChecksApi.list(subjectId),
      teacherWorkspaceApi.listClassroomSubjectStudents(subjectId),
    ])
      .then(([exerciseActivities, notebookActivities, nextStudents]) => {
        if (!cancelled) {
          setActivityOptions(getEligibleStatisticsActivities([...exerciseActivities, ...notebookActivities]))
          setNotebookPeriods([])
          setPeriodsActivityId('')
          setStudents(nextStudents)
          setLoadedScope(scopeKey)
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setStatistics(null)
          setStudents([])
          setActivityOptions([])
          setLoadedScope('')
          setLoadError(statisticsError(error))
          setIsLoading(false)
        }
      })
    return () => { cancelled = true }
  }, [subjectId, reloadKey, scopeKey])

  useEffect(() => {
    if (loadedScope !== scopeKey) {
      return
    }

    if (!selectedActivityId || selectedActivityKind !== 'NOTEBOOK_CHECK') {
      setNotebookPeriods([])
      setPeriodsActivityId(selectedActivityId)
      return
    }

    let cancelled = false
    setNotebookPeriods([])
    setPeriodsActivityId('')
    teacherNotebookChecksApi.getDetail(selectedActivityId)
      .then((detail) => {
        if (cancelled) return
        setNotebookPeriods(detail.periods)
        setPeriodsActivityId(selectedActivityId)
        if (requestedPeriodId && !detail.periods.some((period) => period.id === requestedPeriodId)) {
          const next = new URLSearchParams(params)
          next.delete('statisticsPeriodId')
          setParams(next, { replace: true })
        }
      })
      .catch(() => {
        if (!cancelled) {
          setNotebookPeriods([])
          setPeriodsActivityId(selectedActivityId)
        }
      })

    return () => { cancelled = true }
  }, [loadedScope, scopeKey, selectedActivityId, selectedActivityKind, requestedPeriodId, params, setParams])

  useEffect(() => {
    if (loadedScope !== scopeKey || !requestedActivityId || selectedActivityId) {
      return
    }

    const next = new URLSearchParams(params)
    next.delete('statisticsActivityId')
    setParams(next, { replace: true })
  }, [loadedScope, scopeKey, requestedActivityId, selectedActivityId, params, setParams])

  useEffect(() => {
    if (!subjectId || loadedScope !== scopeKey || (requestedActivityId && !selectedActivityId)) {
      return
    }
    if (selectedActivityKind === 'NOTEBOOK_CHECK' && periodsActivityId !== selectedActivityId) {
      return
    }

    let cancelled = false
    setIsLoading(true)
    setLoadError('')
    teacherResultsApi.getStatistics(subjectId, selectedActivityId || undefined, selectedPeriodId || undefined)
      .then((nextStatistics) => {
        if (!cancelled) setStatistics(nextStatistics)
      })
      .catch((error) => {
        if (!cancelled) {
          setStatistics(null)
          setLoadError(statisticsError(error))
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })

    return () => { cancelled = true }
  }, [subjectId, loadedScope, scopeKey, requestedActivityId, selectedActivityId, selectedActivityKind, periodsActivityId, selectedPeriodId])

  function changeActivity(value: string) {
    const next = new URLSearchParams(params)
    if (value) {
      next.set('statisticsActivityId', value)
    } else {
      next.delete('statisticsActivityId')
    }
    next.delete('statisticsPeriodId')
    setParams(next)
  }

  function changePeriod(value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set('statisticsPeriodId', value)
    else next.delete('statisticsPeriodId')
    setParams(next)
  }

  if (!subjectId) {
    return <div className={embedded ? 'tw-statistics' : 'page-content'}><EmptyState title="Chọn một môn được phân công" detail="Mở Lớp của tôi để xem thống kê đúng lớp và môn." /></div>
  }

  if (isLoading) return <div className={embedded ? 'tw-statistics' : 'page-content'}><p role="status">Đang tải thống kê...</p></div>

  if (loadError || !statistics) {
    return (
      <div className={embedded ? 'tw-statistics' : 'page-content'}>
        <div className="ti-empty" role="alert">
          <AlertCircle size={26} />
          <strong>Không thể tải thống kê</strong>
          <p>{loadError}</p>
          <button type="button" className="ti-button primary" onClick={() => setReloadKey((value) => value + 1)}>
            <RotateCcw size={15} /> Thử lại
          </button>
        </div>
      </div>
    )
  }

  const context = statistics.classroomSubject
  const workspacePath = `${teacherWorkspacePath(context.classroom.id, context.id)}?tab=statistics`
  const studentBase = teacherWorkspacePath(context.classroom.id, context.id)
  const submissionsPath = createStatisticsSubmissionsPath(
    context.classroom.id,
    context.id,
    selectedActivityId,
    selectedActivity?.kind,
    selectedPeriodId
  )
  const totalActivities = statistics.exercise.activityCount + statistics.notebook.activityCount

  return (
    <div className={embedded ? 'tw-statistics ti-stack' : 'page-content ti-stack'}>
      {!embedded && <TeacherBackButton fallbackTo={workspacePath} />}
      <div className="page-heading">
        <h1>Thống kê học tập</h1>
        <p>{context.classroom.name} · {context.subject.name} — tổng hợp hoạt động đã công bố và đóng nhận bài.</p>
      </div>

      <section className="ti-card ti-scope-card" aria-label="Phạm vi thống kê">
        <div className="ti-scope-controls">
          <label className="ti-field" htmlFor="statistics-activity">
            Phạm vi hoạt động
            <select id="statistics-activity" value={selectedActivityId} onChange={(event) => changeActivity(event.target.value)}>
              <option value="">Tất cả hoạt động</option>
              {activityOptions.map((activity) => (
                <option value={activity.id} key={activity.id}>
                  {activity.title} · {activity.kind === 'EXERCISE' ? 'Quiz / tự luận' : 'Kiểm tra vở'}
                </option>
              ))}
            </select>
          </label>
          {selectedActivity?.kind === 'NOTEBOOK_CHECK' && periodsActivityId === selectedActivityId && (
            <label className="ti-field" htmlFor="statistics-period">
              Đợt kiểm tra
              <select id="statistics-period" value={selectedPeriodId} onChange={(event) => changePeriod(event.target.value)}>
                <option value="">Tất cả đợt</option>
                {notebookPeriods.map((period) => (
                  <option value={period.id} key={period.id}>Đợt {period.periodNo}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        <div className="ti-scope-summary">
          <p className="ti-muted">
            {selectedActivity ? `Đang xem riêng: ${selectedActivity.title}.` : 'Đang xem số liệu tổng hợp toàn môn học.'}
          </p>
          <Link className="ti-button" to={submissionsPath}>
            <span>Xem bài nộp{selectedActivity ? ' của hoạt động này' : ''}</span>
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </section>

      <section className="ti-kpi-grid" aria-label="Số liệu nổi bật">
        <article className="ti-kpi-card is-lavender">
          <span>Hoạt động đã ghi nhận</span>
          <strong>{totalActivities}</strong>
          <small>{statistics.exercise.activityCount} bài tập · {statistics.notebook.activityCount} kiểm tra vở</small>
        </article>
        <article className="ti-kpi-card is-matcha">
          <span>Tỷ lệ nộp bài tập</span>
          <strong>{formatRate(statistics.exercise.submissionRate)}</strong>
          <small>{statistics.exercise.submittedSubmissions}/{statistics.exercise.expectedSubmissions} lượt đã nộp</small>
        </article>
        <article className="ti-kpi-card is-butter">
          <span>Điểm trung bình bài tập</span>
          <strong>{statistics.exercise.averageScore === null ? 'Chưa có' : statistics.exercise.averageScore.toFixed(1)}</strong>
          <small>{statistics.exercise.gradedSubmissions} bài đã chấm</small>
        </article>
        <article className="ti-kpi-card is-clay">
          <span>Kiểm tra vở đã chốt</span>
          <strong>{statistics.notebook.finalizedSubmissions}/{statistics.notebook.submittedSubmissions}</strong>
          <small>{statistics.notebook.periodCount} đợt · {formatRate(statistics.notebook.finalizationRate)} hoàn tất</small>
        </article>
      </section>

      <div className="ti-grid">
        <section className="ti-card">
          <h2>Quiz & tự luận</h2>
          <p className="ti-muted">Phân bố tình trạng xử lý bài tập trong phạm vi đang chọn.</p>
          <div className="ti-breakdown-row">
            <span className="ti-chip">Đã chấm: {statistics.exercise.gradedSubmissions}</span>
            <span className="ti-chip warn">Đang chấm: {statistics.exercise.pendingSubmissions}</span>
            <span className={`ti-chip ${statistics.exercise.failedSubmissions > 0 ? 'bad' : 'neutral'}`}>
              Cần xử lý lại: {statistics.exercise.failedSubmissions}
            </span>
          </div>
          <div className="ti-table-wrap ti-margin-top">
            <table className="ti-table">
              <thead>
                <tr>
                  <th>Hoạt động</th>
                  <th>Đã nộp / cần nộp</th>
                  <th>Điểm trung bình</th>
                  <th>Tỷ lệ nộp</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{statistics.exercise.activityCount}</td>
                  <td>{statistics.exercise.submittedSubmissions}/{statistics.exercise.expectedSubmissions}</td>
                  <td>{statistics.exercise.averageScore === null ? 'Chưa có điểm' : statistics.exercise.averageScore.toFixed(1)}</td>
                  <td>{formatRate(statistics.exercise.submissionRate)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section className="ti-card">
          <h2>Kiểm tra vở</h2>
          <p className="ti-muted">
            {statistics.notebook.activityCount} hoạt động · {statistics.notebook.periodCount} đợt · {statistics.notebook.submittedSubmissions}/{statistics.notebook.expectedSubmissions} bài đã nộp · tỷ lệ nộp {formatRate(statistics.notebook.submissionRate)}.
          </p>

          {statistics.notebook.criteria.length === 0 ? (
            <p className="ti-muted">Chưa có tiêu chí kiểm tra vở nào được tổng hợp.</p>
          ) : (
            <div className="ti-criterion-grid">
              {statistics.notebook.criteria.map((item) => {
                const totalIssues = item.needsSupplementation + item.undetermined
                const totalDenominator = Math.max(1, statistics.notebook.finalizedSubmissions, totalIssues)
                const warnPct = Math.round((item.needsSupplementation / totalDenominator) * 100)
                return (
                  <article className="ti-criterion-card" key={item.criterionId}>
                    <strong>{item.content}</strong>
                    <div className="ti-criterion-track" aria-hidden="true">
                      <span style={{ width: `${Math.min(100, warnPct)}%` }} />
                    </div>
                    <div className="ti-criterion-counts">
                      <span>Cần bổ sung: {item.needsSupplementation}</span>
                      <span>Chưa xác định: {item.undetermined}</span>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>
      </div>

      <section className="ti-card">
        <h2>Tiến độ theo học sinh</h2>
        <p className="ti-muted">Chọn một học sinh để xem biểu đồ tiến độ và chi tiết từng bài đã chấm.</p>
        {students.length === 0 ? (
          <EmptyState title="Lớp chưa có học sinh" detail="Danh sách sẽ xuất hiện khi lớp có học sinh." />
        ) : (
          <div className="ti-student-grid">
            {students.map((student) => (
              <Link
                key={student.id}
                className="ti-student-card"
                state={{ returnTo: workspacePath }}
                to={`${studentBase}/students/${student.id}`}
              >
                <span className="ti-student-avatar" aria-hidden="true">
                  {student.name.trim().slice(0, 1).toLocaleUpperCase('vi-VN') || 'H'}
                </span>
                <span className="ti-student-name">
                  <strong>{student.name}</strong>
                  <small>Xem tiến độ & bài nộp</small>
                </span>
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
