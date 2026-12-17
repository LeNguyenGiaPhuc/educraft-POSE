import { useEffect, useState, useMemo, type FormEvent } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Edit3,
  Lock,
  RotateCcw,
  ShieldAlert,
  X,
} from 'lucide-react'
import { ApiError } from '../../../lib/api/client'
import {
  adminApi,
  type AdminAccount,
  type AdminClassroomDetail,
  type AdminClassroomSummary,
  type AdminClassroomSubject,
  type AdminEligibleTeacher,
  type AdminUnassignedStudent,
} from '../../../lib/api/admin'
import { validateClassroomDraft, type ClassroomDraft } from './classroomForm'
import { StudentExcelImportModal } from './StudentExcelImportModal'
import { TransferStudentDialog } from './TransferStudentDialog'
import { ClassroomSubjectTable, ClassroomStudentsTable, type StudentRow, type ClassroomSubjectRow, type SubjectOption } from './ClassroomDetailTables'
import {
  AddStudentDialog,
  ArchiveClassroomDialog,
  AssignTeacherDialog,
  EditClassroomDialog,
  RemoveStudentDialog,
} from './ClassroomDetailDialogs'
import './classrooms.css'
import './classroom-detail.css'
import './classroom-import.css'

export interface ClassroomDetailPageProps {
  classroomId: string
  onBack: () => void
}

type ActiveTab = 'SUBJECTS' | 'STUDENTS'
type StudentSubTab = 'ACTIVE' | 'HISTORY'

function mapStudentRow(classroomId: string, student: AdminClassroomDetail['students'][number]): StudentRow {
  return {
    membership: {
      studentId: student.id,
      classroomId,
      joinedAt: student.joinedAt,
      leftAt: student.leftAt,
    },
    student: {
      id: student.id,
      username: student.username,
      fullName: student.fullName,
      role: 'STUDENT',
      status: 'ACTIVE',
      contact: student.contact ?? '',
      classroomId,
      classroomName: null,
      mustChangePassword: student.mustChangePassword,
      passwordChangedAt: student.passwordChangedAt,
      createdAt: student.joinedAt,
    },
  }
}

function mapClassroomSubject(subject: AdminClassroomSubject, classroomId: string): ClassroomSubjectRow {
  return {
    id: subject.id,
    classroomId,
    subjectId: subject.subjectId,
    teacherId: subject.teacher?.id ?? null,
  }
}

export function ClassroomDetailPage({ classroomId, onBack }: ClassroomDetailPageProps) {
  const [apiClassroom, setApiClassroom] = useState<AdminClassroomDetail | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [isMutating, setIsMutating] = useState(false)
  const [eligibleTeachers, setEligibleTeachers] = useState<AdminEligibleTeacher[]>([])
  const [unassignedStudents, setUnassignedStudents] = useState<AdminUnassignedStudent[]>([])
  const [transferClassrooms, setTransferClassrooms] = useState<AdminClassroomSummary[]>([])
  const [isTransferLoading, setIsTransferLoading] = useState(false)
  const [isTransferring, setIsTransferring] = useState(false)

  useEffect(() => {
    let cancelled = false
    setIsLoading(true)
    setLoadError('')
    adminApi.getClassroom(classroomId)
      .then((data) => {
        if (!cancelled) setApiClassroom(data)
      })
      .catch((error) => {
        if (!cancelled) {
          setApiClassroom(null)
          setLoadError(error instanceof ApiError ? error.message : 'Không thể tải chi tiết lớp học.')
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [classroomId])

  async function refresh() {
    try {
      const data = await adminApi.getClassroom(classroomId)
      setApiClassroom(data)
      setLoadError('')
    } catch (error) {
      setLoadError(error instanceof ApiError ? error.message : 'Không thể tải lại chi tiết lớp học.')
    }
  }

  // Active top-level tab
  const [activeTab, setActiveTab] = useState<ActiveTab>('SUBJECTS')
  // Student sub-tab
  const [studentSubTab, setStudentSubTab] = useState<StudentSubTab>('ACTIVE')

  // Feedback banner
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null)

  // Modals state
  const [isEditOpen, setIsEditOpen] = useState(false)
  const [editDraft, setEditDraft] = useState<ClassroomDraft>({ name: '', gradeLevel: 10, academicYear: '' })
  const [editErrors, setEditErrors] = useState<string[]>([])

  const [isArchiveConfirmOpen, setIsArchiveConfirmOpen] = useState(false)

  // Teacher Assignment Modal state
  const [assigningSubject, setAssigningSubject] = useState<{ cs: ClassroomSubjectRow; subject: SubjectOption } | null>(null)
  const [selectedTeacherId, setSelectedTeacherId] = useState<string | null>(null)

  // Manual Add Student Modal state
  const [isAddStudentOpen, setIsAddStudentOpen] = useState(false)
  const [selectedStudentId, setSelectedStudentId] = useState('')
  const [studentFormError, setStudentFormError] = useState('')

  // Excel Import Modal state
  const [isExcelModalOpen, setIsExcelModalOpen] = useState(false)

  // Unenroll / remove student confirmation modal
  const [removingStudent, setRemovingStudent] = useState<AdminAccount | null>(null)
  const [transferringStudent, setTransferringStudent] = useState<AdminAccount | null>(null)

  // Subjects data
  const classroomSubjectList = useMemo(() => {
    if (!apiClassroom) return []
    return apiClassroom.subjects.map((subject) => mapClassroomSubject(subject, apiClassroom.id))
  }, [apiClassroom])

  // Students data
  const currentActiveStudents = useMemo(() => {
    if (!apiClassroom) return []
    return apiClassroom.students.map((student) => mapStudentRow(apiClassroom.id, student))
  }, [apiClassroom])

  const pastStudents = useMemo(() => {
    if (!apiClassroom) return []
    return apiClassroom.studentHistory.map((student) => mapStudentRow(apiClassroom.id, student))
  }, [apiClassroom])

  function getSubject(id: string): SubjectOption | undefined {
    const subject = apiClassroom?.subjects.find((item) => item.subjectId === id)
    return subject ? { id: subject.subjectId, name: subject.subjectName } : undefined
  }

  function getTeacher(id: string | null): AdminAccount | undefined {
    if (!id || !apiClassroom) return undefined
    const subject = apiClassroom.subjects.find((item) => item.teacher?.id === id)
    if (!subject?.teacher) return undefined
    return {
      id: subject.teacher.id,
      username: subject.teacher.username,
      fullName: subject.teacher.fullName,
      role: 'TEACHER',
      status: 'ACTIVE',
      contact: subject.teacher.contact ?? '',
      classroomId: null,
      classroomName: null,
      qualification: subject.teacher.qualification,
      mustChangePassword: false,
      passwordChangedAt: null,
      createdAt: apiClassroom.updatedAt,
    }
  }

  if (isLoading) {
    return (
      <div className="page-content adm-page cls-container">
        <div className="cls-empty-box"><p>Đang tải chi tiết lớp học...</p></div>
      </div>
    )
  }

  if (loadError || !apiClassroom) {
    return (
      <div className="page-content adm-page cls-container">
        <div className="cls-not-found-card" role="alert">
          <AlertCircle size={40} className="cls-not-found-icon" aria-hidden="true" />
          <h3>Không thể tải lớp học</h3>
          <p>{loadError || `Mã lớp “${classroomId}” không tồn tại hoặc đã bị xóa khỏi hệ thống.`}</p>
          <div className="cls-not-found-actions">
            <button
              type="button"
              className="cls-btn-detail"
              onClick={() => {
                setIsLoading(true)
                void refresh().finally(() => setIsLoading(false))
              }}
            >
              <RotateCcw size={15} aria-hidden="true" /> Thử lại
            </button>
            <button type="button" className="cls-btn-create" onClick={onBack}>
              <ArrowLeft size={16} aria-hidden="true" /> Quay lại danh sách lớp học
            </button>
          </div>
        </div>
      </div>
    )
  }

  const classroom = apiClassroom
  const isArchived = classroom.status === 'ARCHIVED'

  // Open Edit modal
  function openEditModal() {
    if (isArchived) return
    setEditDraft({
      name: classroom.name,
      gradeLevel: classroom.gradeLevel,
      academicYear: classroom.academicYear,
    })
    setEditErrors([])
    setIsEditOpen(true)
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault()
    const validationErrors = validateClassroomDraft(editDraft)
    if (validationErrors.length > 0) {
      setEditErrors(validationErrors)
      return
    }
    setIsMutating(true)
    try {
      await adminApi.updateClassroom(classroom.id, editDraft)
      setIsEditOpen(false)
      await refresh()
      setFeedback({ type: 'success', message: `Đã cập nhật thông tin lớp học "${editDraft.name}" thành công!` })
    } catch (error) {
      setEditErrors([error instanceof ApiError ? error.message : 'Lỗi cập nhật thông tin lớp.'])
    } finally {
      setIsMutating(false)
    }
  }

  // Handle Archive Confirmation
  async function handleConfirmArchive() {
    if (isArchived) return
    setIsMutating(true)
    try {
      await adminApi.archiveClassroom(classroom.id)
      setIsArchiveConfirmOpen(false)
      await refresh()
      setFeedback({ type: 'success', message: `Đã lưu trữ lớp "${classroom.name}". Lớp hiện ở chế độ chỉ đọc.` })
    } catch (error) {
      setFeedback({ type: 'error', message: error instanceof ApiError ? error.message : 'Không thể lưu trữ lớp học.' })
    } finally {
      setIsMutating(false)
    }
  }

  // Open Assign Teacher Modal
  async function handleOpenAssignTeacher(cs: ClassroomSubjectRow) {
    if (isArchived) return
    const sub = getSubject(cs.subjectId)
    if (!sub) return
    setAssigningSubject({ cs, subject: sub })
    setSelectedTeacherId(cs.teacherId)
    setEligibleTeachers([])
    try {
      const teachers = await adminApi.listEligibleTeachers(classroom.id, cs.subjectId)
      setEligibleTeachers(teachers)
    } catch (error) {
      setAssigningSubject(null)
      setFeedback({ type: 'error', message: error instanceof ApiError ? error.message : 'Không thể tải danh sách giáo viên đủ điều kiện.' })
    }
  }

  async function handleSaveTeacherAssignment() {
    if (!assigningSubject) return
    setIsMutating(true)
    try {
      await adminApi.assignTeacher(classroom.id, assigningSubject.subject.id, selectedTeacherId, assigningSubject.cs.teacherId)
      setFeedback({ type: 'success', message: `Đã cập nhật phân công môn ${assigningSubject.subject.name}.` })
      setAssigningSubject(null)
      await refresh()
    } catch (error) {
      setFeedback({ type: 'error', message: error instanceof ApiError ? error.message : 'Không thể cập nhật phân công giáo viên.' })
    } finally {
      setIsMutating(false)
    }
  }

  async function openAddStudentModal() {
    setSelectedStudentId('')
    setStudentFormError('')
    try {
      const response = await adminApi.listUnassignedStudents({ limit: 100 })
      setUnassignedStudents(response.items)
      setIsAddStudentOpen(true)
    } catch (error) {
      setFeedback({ type: 'error', message: error instanceof ApiError ? error.message : 'Không thể tải danh sách học sinh chưa có lớp.' })
    }
  }

  // Handle Manual Student Add
  async function handleManualAddStudent(e: FormEvent) {
    e.preventDefault()
    setStudentFormError('')
    if (!selectedStudentId) {
      setStudentFormError('Vui lòng chọn một học sinh từ danh sách.')
      return
    }
    setIsMutating(true)
    try {
      await adminApi.enrollStudent(classroom.id, selectedStudentId)
      setIsAddStudentOpen(false)
      setSelectedStudentId('')
      await refresh()
      setFeedback({ type: 'success', message: 'Đã thêm học sinh vào lớp.' })
    } catch (error) {
      setStudentFormError(error instanceof ApiError ? error.message : 'Không thể thêm học sinh vào lớp.')
    } finally {
      setIsMutating(false)
    }
  }

  // Handle Unenroll Student
  async function handleConfirmRemoveStudent() {
    if (!removingStudent) return
    setIsMutating(true)
    try {
      await adminApi.removeStudent(classroom.id, removingStudent.id)
      setRemovingStudent(null)
      await refresh()
      setFeedback({ type: 'success', message: `Đã chuyển ${removingStudent.fullName} ra khỏi lớp.` })
    } catch (error) {
      setFeedback({ type: 'error', message: error instanceof ApiError ? error.message : 'Không thể chuyển học sinh ra khỏi lớp.' })
    } finally {
      setIsMutating(false)
    }
  }

  async function openTransferStudent(student: AdminAccount) {
    if (isArchived) return
    setTransferringStudent(student)
    setTransferClassrooms([])
    setIsTransferLoading(true)
    try {
      const result = await adminApi.listClassrooms({ status: 'ACTIVE', page: 1, limit: 100 })
      setTransferClassrooms(result.items.filter((item) => item.id !== classroom.id))
    } catch (error) {
      setTransferringStudent(null)
      setFeedback({ type: 'error', message: error instanceof ApiError ? error.message : 'Không thể tải danh sách lớp đích.' })
    } finally {
      setIsTransferLoading(false)
    }
  }

  async function handleTransferStudent(targetClassroomId: string) {
    if (!transferringStudent) return
    setIsTransferring(true)
    try {
      await adminApi.transferStudent(transferringStudent.id, targetClassroomId)
      const studentName = transferringStudent.fullName
      setTransferringStudent(null)
      await refresh()
      setFeedback({ type: 'success', message: `Đã chuyển ${studentName} sang lớp mới.` })
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        await refresh()
        setFeedback({ type: 'error', message: 'Danh sách phân lớp vừa thay đổi. Đã tải lại dữ liệu, bạn hãy kiểm tra rồi thử lại.' })
      }
      throw error
    } finally {
      setIsTransferring(false)
    }
  }

  // Handle Excel Import Success
  async function handleExcelImportSuccess(count: number) {
    await refresh()
    setFeedback({
      type: 'success',
      message: `Đã thêm ${count} học sinh vào lớp ${classroom.name}.`,
    })
  }

  return (
    <div className="page-content adm-page cls-container">
      {/* Back button */}
      <div>
        <button type="button" className="cls-btn-back" onClick={onBack}>
          <ArrowLeft size={16} /> Quay lại danh sách lớp
        </button>
      </div>

      {/* Feedback banner */}
      {feedback && (
        <div
          className={`cls-feedback-banner ${feedback.type === 'success' ? 'is-success' : 'is-error'}`}
          role={feedback.type === 'error' ? 'alert' : 'status'}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 size={18} aria-hidden="true" />
          ) : (
            <AlertCircle size={18} aria-hidden="true" />
          )}
          <div className="cls-feedback-copy">{feedback.message}</div>
          <button
            type="button"
            className="cls-feedback-close"
            onClick={() => setFeedback(null)}
            aria-label="Đóng thông báo"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Archived Read-Only Warning Banner */}
      {isArchived && (
        <div className="cls-archived-banner" role="note">
          <ShieldAlert size={20} className="cls-archived-banner-icon" aria-hidden="true" />
          <div className="cls-archived-banner-text">
            <strong>Lớp học đã lưu trữ (Chỉ đọc)</strong>
            <p>
              Chỉ xem lịch sử, học liệu và kết quả; không thể thêm học sinh, sửa thông tin hay phân
              công giáo viên mới. Mọi thao tác chỉnh sửa dữ liệu của lớp này đã được khóa.
            </p>
          </div>
        </div>
      )}

      {/* Classroom Header Card */}
      <div className={`cls-detail-header-card ${isArchived ? 'is-archived' : ''}`}>
        <div className="cls-detail-header-main">
          <div className="cls-class-badge-lg">
            Khối {classroom.gradeLevel}
          </div>
          <div className="cls-detail-header-titles">
            <h2>{classroom.name}</h2>
            <div className="cls-detail-header-meta">
              <span className="cls-meta-pill">
                {classroom.academicYear}
              </span>
              <span className="cls-meta-pill">
                <strong>{currentActiveStudents.length}</strong> học sinh
              </span>
              <span
                className={`cls-status-pill ${
                  isArchived ? 'is-archived' : 'is-active'
                }`}
              >
                {isArchived ? 'Đã lưu trữ' : 'Đang hoạt động'}
              </span>
            </div>
          </div>
        </div>

        {/* Actions on Classroom */}
        <div className="cls-detail-header-actions">
          <button
            type="button"
            className="cls-btn-action-outline"
            onClick={openEditModal}
            disabled={isArchived}
            title={isArchived ? 'Lớp đã lưu trữ, không thể chỉnh sửa' : 'Chỉnh sửa thông tin lớp'}
          >
            <Edit3 size={15} aria-hidden="true" /> Chỉnh sửa thông tin
          </button>
          {!isArchived && (
            <button
              type="button"
              className="cls-btn-action-archive"
              onClick={() => setIsArchiveConfirmOpen(true)}
              title="Lưu trữ lớp học này"
            >
              <Lock size={15} aria-hidden="true" /> Lưu trữ lớp học
            </button>
          )}
        </div>
      </div>

      {/* Main Tabs Navigation */}
      <div className="cls-tabs-container" role="tablist" aria-label="Thông tin chi tiết lớp học">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'SUBJECTS'}
          className={`cls-tab-btn ${activeTab === 'SUBJECTS' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('SUBJECTS')}
        >
          <span>Môn học & giáo viên</span>
          <span className="cls-tab-count">{classroomSubjectList.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'STUDENTS'}
          className={`cls-tab-btn ${activeTab === 'STUDENTS' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('STUDENTS')}
        >
          <span>Học sinh & lịch sử</span>
          <span className="cls-tab-count">{currentActiveStudents.length}</span>
        </button>
      </div>

      {activeTab === 'SUBJECTS' && (
        <ClassroomSubjectTable classroomSubjectList={classroomSubjectList} getSubject={getSubject} getTeacher={getTeacher} isArchived={isArchived} onAssignTeacher={handleOpenAssignTeacher} />
      )}
      {activeTab === 'STUDENTS' && (
        <ClassroomStudentsTable studentSubTab={studentSubTab} onSubTabChange={setStudentSubTab} currentActiveStudents={currentActiveStudents} pastStudents={pastStudents} isArchived={isArchived} onImport={() => setIsExcelModalOpen(true)} onAdd={() => void openAddStudentModal()} onTransfer={(student) => void openTransferStudent(student)} onRemove={setRemovingStudent} />
      )}

      {isEditOpen && (
        <EditClassroomDialog
          classroomName={classroom.name}
          draft={editDraft}
          errors={editErrors}
          isMutating={isMutating}
          onDraftChange={setEditDraft}
          onClose={() => setIsEditOpen(false)}
          onSubmit={handleSaveEdit}
        />
      )}

      {isArchiveConfirmOpen && (
        <ArchiveClassroomDialog
          classroom={classroom}
          isMutating={isMutating}
          onClose={() => setIsArchiveConfirmOpen(false)}
          onConfirm={handleConfirmArchive}
        />
      )}

      {assigningSubject && (
        <AssignTeacherDialog
          classroomName={classroom.name}
          assigningSubject={assigningSubject}
          eligibleTeachers={eligibleTeachers}
          selectedTeacherId={selectedTeacherId}
          isMutating={isMutating}
          onSelectTeacher={setSelectedTeacherId}
          onClose={() => setAssigningSubject(null)}
          onSave={handleSaveTeacherAssignment}
        />
      )}

      {isAddStudentOpen && (
        <AddStudentDialog
          classroomName={classroom.name}
          unassignedStudents={unassignedStudents}
          selectedStudentId={selectedStudentId}
          studentFormError={studentFormError}
          isMutating={isMutating}
          onSelectStudent={(value) => {
            setSelectedStudentId(value)
            setStudentFormError('')
          }}
          onClose={() => setIsAddStudentOpen(false)}
          onSubmit={handleManualAddStudent}
        />
      )}

      {removingStudent && (
        <RemoveStudentDialog
          student={removingStudent}
          classroomName={classroom.name}
          isMutating={isMutating}
          onClose={() => setRemovingStudent(null)}
          onConfirm={handleConfirmRemoveStudent}
        />
      )}

      {transferringStudent && (
        <TransferStudentDialog
          student={transferringStudent}
          currentClassroomName={classroom.name}
          classrooms={transferClassrooms}
          isLoading={isTransferLoading}
          isSaving={isTransferring}
          onClose={() => setTransferringStudent(null)}
          onSave={handleTransferStudent}
        />
      )}

      <StudentExcelImportModal
        isOpen={isExcelModalOpen}
        onClose={() => setIsExcelModalOpen(false)}
        classroom={classroom}
        onSuccess={handleExcelImportSuccess}
      />
    </div>
  )
}
