import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import type { TeacherClassroomSummary, TeacherClassroomSubjectContext } from '../../../../../../frontend/src/lib/api/teacher/types'
import { ClassroomSection } from '../../../../../../frontend/src/features/teacher/classes/AssignedClassesPage'
import { TeacherWorkspaceHeader } from '../../../../../../frontend/src/features/teacher/classes/TeacherSubjectWorkspace'

const assignedSubject = { id: 'subject-1', classroomId: 'class-1', name: 'Lịch sử', subjectId: 'history', teacherId: 'teacher-1' }
const classroom: TeacherClassroomSummary = { id: 'class-1', name: '11A2 Demo', academicYear: '2026-2027', gradeLevel: 11, status: 'ACTIVE', readOnly: false, promptTopicsEligible: true, studentCount: 28, subjects: [assignedSubject] }
const context: TeacherClassroomSubjectContext = { classroomSubjectId: 'subject-1', classroomId: 'class-1', classroomName: '11A2 Demo', classroomStatus: 'ACTIVE', readOnly: false, academicYear: '2026-2027', gradeLevel: 11, subjectId: 'history', subjectName: 'Lịch sử', teacherId: 'teacher-1', lessonCount: 4, activityCount: 3, studentCount: 28 }

describe('Teacher classroom presentation', () => {
  it('shows class, subject, year and current status at entry', () => {
    const html = renderToStaticMarkup(<MemoryRouter><ClassroomSection title="Lớp hiện tại" classrooms={[classroom]} /></MemoryRouter>)
    expect(html).toContain('11A2 Demo')
    expect(html).toContain('Lịch sử')
    expect(html).toContain('2026-2027')
    expect(html).toContain('Đang dạy')
    expect(html).toContain('/teacher/classes/class-1/subjects/subject-1')
  })

  it('keeps archived class read-only and shows the same context in workspace', () => {
    const archived = { ...classroom, status: 'ARCHIVED' as const, readOnly: true }
    const entry = renderToStaticMarkup(<MemoryRouter><ClassroomSection title="Lịch sử giảng dạy" classrooms={[archived]} archived /></MemoryRouter>)
    const header = renderToStaticMarkup(<TeacherWorkspaceHeader context={{ ...context, classroomStatus: 'ARCHIVED', readOnly: true }} />)
    expect(entry).toContain('Chỉ xem')
    expect(header).toContain('11A2 Demo')
    expect(header).toContain('Lịch sử')
    expect(header).toContain('2026-2027')
    expect(header).toContain('Chỉ xem')
  })
})
