import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MemoryRouter } from 'react-router'
import { PendingMaterialUploadRow, LessonMaterialRecord } from '../../../../../../frontend/src/features/teacher/lessons/TeacherLessonPage'
import { LessonRow } from '../../../../../../frontend/src/features/teacher/lessons/TeacherLessonsPanel'
import type { TeacherLessonMaterial, TeacherLessonSummary } from '../../../../../../frontend/src/lib/api/teacher/lessons'
import type { TeacherClassroomSubjectContext } from '../../../../../../frontend/src/lib/api/teacher/types'

describe('PendingMaterialUploadRow', () => {
  it('shows a selected file immediately while the upload request is running', () => {
    const html = renderToStaticMarkup(<PendingMaterialUploadRow fileName="ĐẠI VIỆT THỜI LÝ.docx" />)

    expect(html).toContain('ĐẠI VIỆT THỜI LÝ.docx')
    expect(html).toContain('Đang tải lên')
    expect(html).toContain('aria-live="polite"')
  })
})

const context: TeacherClassroomSubjectContext = { classroomSubjectId: 'subject-1', classroomId: 'class-1', classroomName: '11A2', classroomStatus: 'ACTIVE', readOnly: false, academicYear: '2026-2027', gradeLevel: 11, subjectId: 'history', subjectName: 'Lịch sử', teacherId: 'teacher-1', lessonCount: 1, activityCount: 0, studentCount: 28 }
const material: TeacherLessonMaterial = { id: 'material-1', fileName: 'Bài giảng nhà Lý.docx', status: 'DRAFT', createdAt: '2026-11-30T00:00:00.000Z', activeVersionId: 'version-2', versions: [{ id: 'version-2', versionNo: 2, mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', byteSize: '1024', processingStatus: 'FAILED', uploadedAt: '2026-11-30T00:00:00.000Z', segments: [] }] }

describe('Teacher lesson presentation', () => {
  it('keeps publication and material processing state next to the source', () => {
    const lesson: TeacherLessonSummary = { id: 'lesson-1', classroomSubjectId: 'subject-1', title: 'Nhà Lý', status: 'DRAFT', publishedAt: null, createdAt: '2026-11-30T00:00:00.000Z', updatedAt: '2026-11-30T00:00:00.000Z', materials: [{ id: 'material-1', name: material.fileName, version: 2, processing: 'FAILED', activeVersionId: 'version-2', sourcePosition: '' }] }
    const html = renderToStaticMarkup(<MemoryRouter><LessonRow lesson={lesson} context={context} /></MemoryRouter>)
    expect(html).toContain('Nhà Lý')
    expect(html).toContain('Bản nháp')
    expect(html).toContain('Bài giảng nhà Lý.docx')
    expect(html).toContain('Phiên bản 2')
    expect(html).toContain('Xử lý thất bại')
  })

  it('keeps file failure and retry control together in the lesson detail', () => {
    const html = renderToStaticMarkup(<LessonMaterialRecord material={material} readOnly={false} isMutating={false} isUploadingVersion={false} onDownload={() => {}} onRetry={() => {}} onArchive={() => {}} onUploadVersion={() => {}} />)
    expect(html).toContain('Bài giảng nhà Lý.docx')
    expect(html).toContain('mới nhất v2')
    expect(html).toContain('Xử lý thất bại')
    expect(html).toContain('Xử lý lại')
  })
})
