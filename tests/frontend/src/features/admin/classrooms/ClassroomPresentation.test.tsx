import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ClassroomsTable } from '../../../../../../frontend/src/features/admin/classrooms/ClassroomsTable'
import {
  ClassroomStudentsTable,
  ClassroomSubjectTable,
  type ClassroomSubjectRow,
  type StudentRow,
} from '../../../../../../frontend/src/features/admin/classrooms/ClassroomDetailTables'
import { TransferStudentDialog } from '../../../../../../frontend/src/features/admin/classrooms/TransferStudentDialog'
import {
  ArchiveClassroomDialog,
  RemoveStudentDialog,
} from '../../../../../../frontend/src/features/admin/classrooms/ClassroomDetailDialogs'
import { StudentExcelImportModal } from '../../../../../../frontend/src/features/admin/classrooms/StudentExcelImportModal'
import type { AdminClassroomSummary, AdminAccount } from '../../../../../../frontend/src/lib/api/admin'

const activeClass: AdminClassroomSummary = {
  id: 'cls-10a1',
  name: '10A1',
  gradeLevel: 10,
  academicYear: '2026–2027',
  status: 'ACTIVE',
  studentCount: 24,
  subjectCount: 4,
  assignedTeacherCount: 1,
  createdAt: '2026-09-01T00:00:00.000Z',
  updatedAt: '2026-09-01T00:00:00.000Z',
}

const archivedClass: AdminClassroomSummary = {
  id: 'cls-12a9',
  name: '12A9',
  gradeLevel: 12,
  academicYear: '2025–2026',
  status: 'ARCHIVED',
  studentCount: 0,
  subjectCount: 2,
  assignedTeacherCount: 2,
  createdAt: '2025-09-01T00:00:00.000Z',
  updatedAt: '2026-05-30T00:00:00.000Z',
}

const studentAccount: AdminAccount = {
  id: 'stu-1',
  username: 'an.nguyen',
  fullName: 'Nguyễn Văn An',
  role: 'STUDENT',
  status: 'ACTIVE',
  contact: 'an@example.com',
  classroomId: 'cls-10a1',
  classroomName: '10A1',
  mustChangePassword: true,
  passwordChangedAt: null,
  createdAt: '2026-09-01T00:00:00.000Z',
}

const activeRosterRow: StudentRow = {
  membership: {
    studentId: 'stu-1',
    classroomId: 'cls-10a1',
    joinedAt: '2026-09-01T00:00:00.000Z',
    leftAt: null,
  },
  student: studentAccount,
}

const historyRosterRow: StudentRow = {
  membership: {
    studentId: 'stu-2',
    classroomId: 'cls-10a1',
    joinedAt: '2026-09-01T00:00:00.000Z',
    leftAt: '2026-10-15T00:00:00.000Z',
  },
  student: {
    ...studentAccount,
    id: 'stu-2',
    username: 'binh.tran',
    fullName: 'Trần Thị Bình',
    contact: '0912345678',
    mustChangePassword: false,
    passwordChangedAt: '2026-09-05T00:00:00.000Z',
  },
}

describe('Admin classrooms presentation', () => {
  it('renders active and archived statuses cleanly and accessible open actions', () => {
    const markup = renderToStaticMarkup(
      <ClassroomsTable
        classrooms={[activeClass, archivedClass]}
        isLoading={false}
        loadError=""
        onRetry={vi.fn()}
        onResetFilters={vi.fn()}
        onSelect={vi.fn()}
      />
    )

    expect(markup).toContain('10A1')
    expect(markup).toContain('Đang học')
    expect(markup).toContain('1/4 môn')
    expect(markup).toContain('25%')
    expect(markup).toContain('12A9')
    expect(markup).toContain('Đã lưu trữ')
    expect(markup).toContain('Mở lớp 10A1')
  })

  it('distinguishes current enrollment vs history and disables mutations for archived classes', () => {
    const subjectRows: ClassroomSubjectRow[] = [
      { id: 'cs-1', classroomId: 'cls-12a9', subjectId: 'sub-1', teacherId: null },
    ]

    const subjectsMarkup = renderToStaticMarkup(
      <ClassroomSubjectTable
        classroomSubjectList={subjectRows}
        getSubject={() => ({ id: 'sub-1', code: 'TOAN', name: 'Toán học' })}
        getTeacher={() => undefined}
        isArchived
        onAssignTeacher={vi.fn()}
      />
    )
    expect(subjectsMarkup).toContain('Chưa phân công')
    expect(subjectsMarkup).toContain('disabled=""')

    const activeRosterMarkup = renderToStaticMarkup(
      <ClassroomStudentsTable
        studentSubTab="ACTIVE"
        onSubTabChange={vi.fn()}
        currentActiveStudents={[activeRosterRow]}
        pastStudents={[historyRosterRow]}
        isArchived
        onImport={vi.fn()}
        onAdd={vi.fn()}
        onTransfer={vi.fn()}
        onRemove={vi.fn()}
      />
    )
    expect(activeRosterMarkup).toContain('Học sinh hiện tại')
    expect(activeRosterMarkup).toContain('Lịch sử phân lớp')
    expect(activeRosterMarkup).toContain('tối đa một lớp hiện tại')
    expect(activeRosterMarkup).toContain('Nguyễn Văn An')
    expect(activeRosterMarkup).toContain('Mật khẩu ban đầu')
    expect(activeRosterMarkup).toContain('disabled=""')

    const historyMarkup = renderToStaticMarkup(
      <ClassroomStudentsTable
        studentSubTab="HISTORY"
        onSubTabChange={vi.fn()}
        currentActiveStudents={[activeRosterRow]}
        pastStudents={[historyRosterRow]}
        isArchived={false}
        onImport={vi.fn()}
        onAdd={vi.fn()}
        onTransfer={vi.fn()}
        onRemove={vi.fn()}
      />
    )
    expect(historyMarkup).toContain('Trần Thị Bình')
    expect(historyMarkup).toContain('lưu làm lịch sử')
  })

  it('explains source, destination, and consequences before transferring, removing, or archiving', () => {
    const transferMarkup = renderToStaticMarkup(
      <TransferStudentDialog
        student={studentAccount}
        currentClassroomName="10A1"
        classrooms={[
          activeClass,
          { ...activeClass, id: 'cls-10a2', name: '10A2' },
        ]}
        isLoading={false}
        isSaving={false}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />
    )
    expect(transferMarkup).toContain('role="dialog"')
    expect(transferMarkup).toContain('aria-modal="true"')
    expect(transferMarkup).toContain('Lớp nguồn')
    expect(transferMarkup).toContain('Lớp đích')
    expect(transferMarkup).toContain('10A1')
    expect(transferMarkup).toContain('10A2')
    expect(transferMarkup).toContain('Lịch sử phân lớp')
    expect(transferMarkup).toContain('Hệ quả')

    const removeMarkup = renderToStaticMarkup(
      <RemoveStudentDialog
        student={studentAccount}
        classroomName="10A1"
        isMutating={false}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />
    )
    expect(removeMarkup).toContain('role="dialog"')
    expect(removeMarkup).toContain('Nguyễn Văn An')
    expect(removeMarkup).toContain('Lịch sử phân lớp')
    expect(removeMarkup).toContain('Chưa xếp lớp')

    const archiveMarkup = renderToStaticMarkup(
      <ArchiveClassroomDialog
        classroom={activeClass}
        isMutating={false}
        onClose={vi.fn()}
        onConfirm={vi.fn()}
      />
    )
    expect(archiveMarkup).toContain('role="dialog"')
    expect(archiveMarkup).toContain('10A1')
    expect(archiveMarkup).toContain('chỉ đọc')
    expect(archiveMarkup).toContain('không thể hoàn tác')
  })

  it('shows clear four-step guidance inside the student Excel import dialog', () => {
    const markup = renderToStaticMarkup(
      <StudentExcelImportModal
        isOpen
        onClose={vi.fn()}
        classroom={activeClass}
        onSuccess={vi.fn()}
      />
    )

    expect(markup).toContain('role="dialog"')
    expect(markup).toContain('aria-modal="true"')
    expect(markup).toContain('1. Chọn file')
    expect(markup).toContain('2. Đối chiếu')
    expect(markup).toContain('3. Mật khẩu')
    expect(markup).toContain('4. Xác nhận')
  })
})
