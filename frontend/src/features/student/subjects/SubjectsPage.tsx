import { ArrowRight, BookOpen, GraduationCap } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'
import type { StudentWorkspace } from '../../../lib/api/student'
import { useApiData } from '../../../lib/api/useApiData'
import { StudentScenarioControl } from '../ScenarioControl'
import { useStudentScenario } from '../useStudentScenario'
import '../student.css'
import './subjects.css'

export function SubjectsPage() {
  const { data, loading, error } = useApiData<StudentWorkspace>('/student/workspace')
  const { scenario, setScenario } = useStudentScenario(data)
  const [params, setParams] = useSearchParams()
  const scope = scenario === 'history-only' || params.get('class') === 'history' ? 'history' : 'current'
  const memberships = scope === 'history' ? data?.history ?? [] : data?.current ? [data.current] : []
  const subjects = memberships.flatMap((membership) => membership.subjects.map((subject) => ({
    ...subject, classroomName: membership.classroom.name, academicYear: membership.classroom.academicYear,
  })))

  function changeScope(next: 'current' | 'history') {
    const updated = new URLSearchParams(params)
    if (next === 'history') updated.set('class', 'history')
    else updated.delete('class')
    setParams(updated)
  }

  if (loading) return <div className="page-content student-page"><p role="status">Đang tải môn học…</p></div>
  if (error) return <div className="page-content student-page"><section className="panel student-empty" role="alert"><h2>Không tải được môn học</h2><p>{error}</p></section></div>

  return (
    <div className="page-content student-page subject-catalog">
      <header className="page-heading student-studio-hero student-studio-hero--page student-studio-hero--matcha">
        <div>
          <h1>{scope === 'history' ? 'Môn học lớp đã học' : 'Môn học của em'}</h1>
          <p>{scope === 'history' ? 'Xem lại bài giảng và học liệu của lớp học trước.' : 'Chọn một môn để đọc bài giảng, tóm tắt học liệu hoặc tự ôn.'}</p>
        </div>
      </header>

      <StudentScenarioControl workspace={data} scenario={scenario} onScenarioChange={setScenario} />

      {scenario === 'unassigned' ? (
        <section className="panel student-empty">
          <GraduationCap size={34} aria-hidden="true" />
          <h2>Em chưa được xếp lớp</h2>
          <p>Môn học sẽ xuất hiện sau khi quản trị viên thêm em vào một lớp đang hoạt động.</p>
        </section>
      ) : (
        <>
          <div className="subject-scope-row">
            <div>
              <span>{scope === 'history' ? `Lớp đã học · ${memberships.length} lớp` : `Lớp hiện tại · ${data?.current?.classroom.name ?? ''}`}</span>
              <h2>{subjects.length} môn học</h2>
            </div>
            {scenario === 'current' && data?.history.length ? (
              <button
                type="button"
                aria-pressed={scope === 'history'}
                onClick={() => changeScope(scope === 'current' ? 'history' : 'current')}
              >
                {scope === 'current' ? 'Xem lớp đã học' : 'Về lớp hiện tại'} <ArrowRight aria-hidden="true" size={16} />
              </button>
            ) : null}
          </div>

          {subjects.length ? (
            <div className="subject-catalog-grid">
              {subjects.map((subject) => {
                const query = scope === 'history' ? '?class=history' : ''
                return (
                  <Link className="subject-catalog-card" to={`/student/subjects/${subject.id}${query}`} key={subject.id}>
                    <span className="subject-icon"><BookOpen aria-hidden="true" size={20} /></span>
                    <span className="subject-card-copy">
                      <strong>{subject.name}</strong>
                      <small>{scope === 'history' && `${subject.classroomName} · ${subject.academicYear} · `}{subject.lessons.length} bài học · {subject.teacher?.name ?? 'Chưa phân công giáo viên'}</small>
                    </span>
                    <ArrowRight aria-hidden="true" className="subject-arrow" size={18} />
                  </Link>
                )
              })}
            </div>
          ) : (
            <section className="panel student-empty">
              <BookOpen size={30} aria-hidden="true" />
              <h2>Chưa có môn học để xem</h2>
              <p>Lớp này chưa có môn học hoặc học liệu được công bố.</p>
            </section>
          )}
        </>
      )}
    </div>
  )
}
