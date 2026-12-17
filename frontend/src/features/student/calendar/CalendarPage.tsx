import { useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import type { StudentCalendar, StudentWorkspace } from '../../../lib/api/student'
import { useApiData } from '../../../lib/api/useApiData'
import { formatVietnamLongDateTime, formatVietnamTime } from '../../../lib/date/format'
import { useStudentScenario } from '../useStudentScenario'
import { formatCalendarEventType, studentCalendarDay } from './calendarDay'
import './calendar.css'

const weekdays = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']

export function CalendarPage() {
  const { data: workspace, loading: workspaceLoading, error: workspaceError } = useApiData<StudentWorkspace>('/student/workspace')
  const { scenario } = useStudentScenario(workspace)
  const { data, loading, error } = useApiData<StudentCalendar>('/student/calendar')
  const [today] = useState(() => new Date())
  const todayKey = studentCalendarDay(today.toISOString())
  const [month, setMonth] = useState(() => ({
    year: Number(todayKey.slice(0, 4)),
    month: Number(todayKey.slice(5, 7)) - 1,
  }))
  const [selectedId, setSelectedId] = useState('')
  const [selectedDay, setSelectedDay] = useState<number | null>(null)
  const [classId, setClassId] = useState('')

  if (workspaceLoading || loading) return <div className="page-content student-page"><p role="status">Đang tải lịch…</p></div>
  if (workspaceError || error) {
    return (
      <div className="page-content student-page">
        <section className="panel student-empty" role="alert">
          <h2>Không tải được lịch</h2>
          <p>{workspaceError || error}</p>
        </section>
      </div>
    )
  }
  if (!workspace || !data) return null

  const memberships = [...(workspace.current ? [workspace.current] : []), ...workspace.history]
  const defaultClass = scenario === 'history-only' ? workspace.history[0]?.classroom.id : workspace.current?.classroom.id ?? workspace.history[0]?.classroom.id
  const activeClassId = classId || defaultClass || ''
  const selectedMembership = memberships.find((item) => item.classroom.id === activeClassId)
  const historical = Boolean(selectedMembership && selectedMembership.classroom.id !== workspace.current?.classroom.id)
  const allowedEvents = data.events.filter((event) => event.classroomSubject.classroom.id === activeClassId)
  const monthKey = `${month.year}-${String(month.month + 1).padStart(2, '0')}`
  const monthEvents = allowedEvents.filter((event) => studentCalendarDay(event.starts_at).startsWith(monthKey))
  const selectedDayEvents = selectedDay === null ? [] : monthEvents.filter((event) => Number(studentCalendarDay(event.starts_at).slice(8, 10)) === selectedDay)
  const selected = allowedEvents.find((event) => event.id === selectedId)
  const offset = (new Date(month.year, month.month, 1).getDay() + 6) % 7
  const days = new Date(month.year, month.month + 1, 0).getDate()

  function moveMonth(delta: number) {
    const next = new Date(month.year, month.month + delta, 1)
    setMonth({ year: next.getFullYear(), month: next.getMonth() })
    setSelectedId('')
    setSelectedDay(null)
  }

  function eventPath(event: NonNullable<typeof selected>) {
    const historyQuery = historical ? '?class=history' : ''
    if (event.lesson_id) return `/student/lessons/${event.lesson_id}${historyQuery}`
    if (event.activity_id) {
      const activityQuery = `&activity=${event.activity_id}`
      return `/student/activities?subject=${event.classroom_subject_id}${activityQuery}${historical ? '&class=history' : ''}`
    }
    return null
  }

  return (
    <div className="page-content student-calendar">
      <header className="page-heading student-studio-hero student-studio-hero--page">
        <div>
          <h1>Lịch</h1>
          <p>Theo dõi lịch bài học, hạn nộp bài tập và kiểm tra vở theo lớp.</p>
        </div>
      </header>

      <label className="sc-scope">
        Lớp
        <select
          value={activeClassId}
          onChange={(event) => {
            setClassId(event.target.value)
            setSelectedId('')
            setSelectedDay(null)
          }}
        >
          {memberships.map((membership) => (
            <option value={membership.classroom.id} key={membership.classroom.id}>
              {membership.classroom.name}{membership.classroom.id === workspace.current?.classroom.id ? ' · hiện tại' : ' · đã học, chỉ xem'}
            </option>
          ))}
        </select>
      </label>

      <div className="sc-columns">
        <section className="panel sc-month" aria-label="Lịch tháng">
          <div className="sc-toolbar">
            <button type="button" onClick={() => moveMonth(-1)} aria-label="Tháng trước"><ChevronLeft size={18} /></button>
            <h2 aria-live="polite">Tháng {month.month + 1} · {month.year}</h2>
            <button type="button" onClick={() => moveMonth(1)} aria-label="Tháng sau"><ChevronRight size={18} /></button>
          </div>
          <div className="sc-week" aria-hidden="true">{weekdays.map((day) => <span key={day}>{day}</span>)}</div>
          <div className="sc-days">
            {Array.from({ length: offset }, (_, index) => <span className="sc-blank" key={`blank-${index}`} />)}
            {Array.from({ length: days }, (_, index) => {
              const day = index + 1
              const dayKey = `${monthKey}-${String(day).padStart(2, '0')}`
              const events = monthEvents.filter((event) => Number(studentCalendarDay(event.starts_at).slice(8, 10)) === day)
              const isToday = dayKey === todayKey
              return (
                <div
                  className={`sc-day ${events.length ? 'has-events' : ''} ${selectedDay === day ? 'is-selected' : ''} ${isToday ? 'is-today' : ''}`}
                  key={day}
                >
                  <button
                    className="sc-date-button"
                    type="button"
                    aria-label={`Xem ngày ${day}/${month.month + 1}/${month.year}`}
                    aria-pressed={selectedDay === day}
                    onClick={() => {
                      setSelectedDay(day)
                      setSelectedId(events[0]?.id ?? '')
                    }}
                  >
                    {day}
                  </button>
                  {events.map((event) => (
                    <button
                      key={event.id}
                      type="button"
                      className={selectedId === event.id ? 'is-active-event' : ''}
                      aria-label={`${day}/${month.month + 1}: ${event.title}`}
                      aria-pressed={selectedId === event.id}
                      onClick={() => {
                        setSelectedDay(day)
                        setSelectedId(event.id)
                      }}
                    >
                      <span className="sc-event-dot" />
                      <span className="sc-event-title">{event.title}</span>
                    </button>
                  ))}
                </div>
              )
            })}
          </div>
          {selectedDay !== null && (
            <section key={`${monthKey}-${selectedDay}`} className="sc-day-summary" aria-label={`Sự kiện ngày ${selectedDay}/${month.month + 1}`}>
              <h3>Ngày {selectedDay}/{month.month + 1}/{month.year}</h3>
              {selectedDayEvents.length ? (
                <ul>
                  {selectedDayEvents.map((event) => (
                    <li key={event.id}>
                      <button type="button" aria-pressed={selectedId === event.id} onClick={() => setSelectedId(event.id)}>
                        <strong>{event.title}</strong>
                        <span>{formatVietnamTime(event.starts_at)} · {formatCalendarEventType(event.event_type)} · {event.classroomSubject.subject.name}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>Ngày này chưa có sự kiện đã công bố.</p>
              )}
            </section>
          )}
          {!monthEvents.length && <p className="sc-empty" role="status"><CalendarDays size={20} />Tháng này chưa có sự kiện đã công bố.</p>}
        </section>

        <section className="panel sc-detail" aria-label="Chi tiết sự kiện">
          <h2>Chi tiết sự kiện</h2>
          {selected ? (
            <>
              <div className="sc-detail-badges">
                <span className="sc-badge">{formatCalendarEventType(selected.event_type)}</span>
                {historical && <span className="sc-badge">Lớp đã học · chỉ xem</span>}
              </div>
              <h3>{selected.title}</h3>
              <dl>
                <dt>Lớp · môn</dt>
                <dd>{selected.classroomSubject.classroom.name} · {selected.classroomSubject.subject.name}</dd>
                <dt>Thời gian</dt>
                <dd>{formatVietnamLongDateTime(selected.starts_at)}</dd>
                <dt>Nội dung</dt>
                <dd>{selected.details}</dd>
              </dl>
              {eventPath(selected) && <Link className="student-action secondary" to={eventPath(selected)!}>Mở nội dung liên quan</Link>}
            </>
          ) : (
            <div className="sc-detail-empty">
              <CalendarDays aria-hidden="true" size={26} />
              <p>Chọn một ngày hoặc sự kiện trên lịch để xem chi tiết.</p>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
