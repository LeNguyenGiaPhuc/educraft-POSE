import type { StudentScenario } from './useStudentScenario'
import type { StudentWorkspace } from '../../lib/api/student'
import './scenario.css'

export function StudentScenarioControl({ workspace: data, scenario, onScenarioChange }: {
  workspace: StudentWorkspace | null
  scenario: StudentScenario
  onScenarioChange: (next: StudentScenario) => void
}) {
  if (!data) return null
  return <label className="student-scenario">Phạm vi lớp
    <select value={scenario === 'history-only' ? 'history' : data.current ? 'current' : 'unassigned'} onChange={(event) => onScenarioChange(event.target.value === 'history' ? 'history-only' : 'current')}>
      {data.current && <option value="current">Lớp hiện tại · {data.current.classroom.name}</option>}
      {data.history.length > 0 && <option value="history">Lớp đã học · chỉ xem</option>}
      {!data.current && !data.history.length && <option value="unassigned">Chưa được phân lớp</option>}
    </select>
  </label>
}
