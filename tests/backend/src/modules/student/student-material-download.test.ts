import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../../../../../backend/src/lib/prisma.js';
import { studentService } from '../../../../../backend/src/modules/student/student.service.js';
import { defaultStorageProvider } from '../../../../../backend/src/modules/storage/storage-factory.js';

describe('student material download', () => {
  it('serves the retained published version when a legacy active pointer is unpublished', async () => {
    vi.spyOn(prisma.learningMaterial, 'findFirst').mockResolvedValue({
      file_name: 'Demo.docx', activeVersion: { processing_status: 'PROCESSED', published_at: null },
      versions: [{ processing_status: 'PROCESSED', published_at: new Date(), storage_key: 'v1.docx', mime_type: 'application/octet-stream' }],
    } as never);
    const open = vi.spyOn(defaultStorageProvider, 'open').mockResolvedValue(Buffer.from('V1'));
    await expect(studentService.downloadMaterial('s', 'l', 'm')).resolves.toMatchObject({ buffer: Buffer.from('V1') });
    expect(open).toHaveBeenCalledWith('v1.docx');
  });
  const published = {
    id: 'material-1', file_name: 'Đại Việt.docx', status: 'PUBLISHED',
    lesson_id: 'lesson-1',
    lesson: { status: 'PUBLISHED', classroomSubject: { classroom_id: 'class-1', classroom: { enrollments: [{ student_id: 'student-1' }] } } },
    versions: [{ processing_status: 'PROCESSED', published_at: new Date(), storage_key: 'file.docx', mime_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }],
  };

  beforeEach(() => vi.restoreAllMocks());

  it('downloads the active published version for a member of a current or former class', async () => {
    const query = vi.spyOn(prisma.learningMaterial, 'findFirst').mockResolvedValue(published as never);
    vi.spyOn(defaultStorageProvider, 'open').mockResolvedValue(Buffer.from('file bytes'));
    const result = await studentService.downloadMaterial('student-1', 'lesson-1', 'material-1');
    expect(result.buffer.toString()).toBe('file bytes');
    expect(result.fileName).toBe('Đại Việt.docx');
    expect(query).toHaveBeenCalledWith(expect.objectContaining({ where: {
      id: 'material-1', lesson_id: 'lesson-1', status: 'PUBLISHED',
      lesson: { status: 'PUBLISHED', classroomSubject: { classroom: { enrollments: { some: { student_id: 'student-1' } } } } },
    } }));
  });

  it('shows only the active published version in the lesson page', async () => {
    vi.spyOn(prisma.classroomEnrollment, 'findMany').mockResolvedValue([{ classroom_id: 'class-1' }] as never);
    vi.spyOn(prisma.lesson, 'findFirst').mockResolvedValue({
      id: 'lesson-1', title: 'Thời Lý', classroom_subject_id: 'cs-1', published_at: new Date(),
      classroomSubject: { subject: { name: 'Lịch sử' }, classroom: { id: 'class-1', name: '11A', academic_year: '2026-2027', status: 'ACTIVE' } },
      materials: [{ id: 'material-1', file_name: 'Đại Việt.docx', versions: [{
        id: 'version-2', version_no: 2, processing_status: 'PROCESSED', published_at: new Date(), segments: [],
      }] }],
    } as never);
    const result = await studentService.getLesson('student-1', 'lesson-1');
    expect(result.materials[0].versions.map((version) => version.id)).toEqual(['version-2']);
  });

  it('denies a material outside the requested published lesson or membership before reading storage', async () => {
    vi.spyOn(prisma.learningMaterial, 'findFirst').mockResolvedValue(null);
    const open = vi.spyOn(defaultStorageProvider, 'open');
    await expect(studentService.downloadMaterial('student-1', 'lesson-2', 'material-1')).rejects.toMatchObject({ statusCode: 404 });
    expect(open).not.toHaveBeenCalled();
  });

  it.each([
    { versions: [] },
    { versions: [{ ...published.versions[0], processing_status: 'PENDING' }] },
    { versions: [{ ...published.versions[0], published_at: null }] },
  ])('denies an unavailable version before reading private storage', async (change) => {
    vi.spyOn(prisma.learningMaterial, 'findFirst').mockResolvedValue({ ...published, ...change } as never);
    const open = vi.spyOn(defaultStorageProvider, 'open');
    await expect(studentService.downloadMaterial('student-1', 'lesson-1', 'material-1')).rejects.toMatchObject({ statusCode: 404 });
    expect(open).not.toHaveBeenCalled();
  });
});

it('downloads the published file with its version filename, not the original material name', async () => {
  vi.spyOn(prisma.learningMaterial, 'findFirst').mockResolvedValue({ file_name: 'Original.docx', versions: [{ file_name: 'Replacement.pdf', processing_status: 'PROCESSED', published_at: new Date(), storage_key: 'v2.pdf', mime_type: 'application/pdf' }] } as never);
  vi.spyOn(defaultStorageProvider, 'open').mockResolvedValue(Buffer.from('V2'));
  await expect(studentService.downloadMaterial('s', 'l', 'm')).resolves.toMatchObject({ fileName: 'Replacement.pdf' });
});
