import { beforeEach, expect, it, vi } from 'vitest';
import { prisma } from '../../../../../backend/src/lib/prisma.js';
import { defaultStorageProvider } from '../../../../../backend/src/modules/storage/storage-factory.js';
import { studentSourceService } from '../../../../../backend/src/modules/student/student-source.service.js';

const source = {
  id: 'segment', content: 'Original V1', processing_status: 'PROCESSED', position_type: 'PAGE', position_index: 3, position_label: 'Trang 3',
  materialVersion: { id: 'v1', version_no: 1, processing_status: 'PROCESSED', published_at: new Date(), storage_key: 'v1.pdf', mime_type: 'application/pdf',
    material: { id: 'm', file_name: 'Demo.pdf', status: 'PUBLISHED', lesson: { id: 'l', title: 'Demo', status: 'PUBLISHED', classroom_subject_id: 'cs', classroomSubject: { classroom_id: 'class' } } } },
};
beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(prisma.materialSegment, 'findUnique').mockResolvedValue(source as never);
  vi.spyOn(prisma.classroomEnrollment, 'findFirst').mockResolvedValue({ id: 'e' } as never);
  vi.spyOn(prisma.materialVersion, 'findFirst').mockResolvedValue({ id: 'v2' } as never);
  vi.spyOn(prisma.materialSegment, 'findFirst').mockResolvedValue(null);
});
it('denies old unreferenced versions before opening storage', async () => {
  const open = vi.spyOn(defaultStorageProvider, 'open');
  await expect(studentSourceService.downloadSource('student', 'segment')).rejects.toMatchObject({ statusCode: 404 });
  expect(open).not.toHaveBeenCalled();
});
it('opens the exact retained cited version without exposing its storage key', async () => {
  const owned = vi.spyOn(prisma.materialSegment, 'findFirst').mockResolvedValue({ id: 'segment' } as never);
  const open = vi.spyOn(defaultStorageProvider, 'open').mockResolvedValue(Buffer.from('V1'));
  const view = await studentSourceService.readSource('student', 'segment');
  expect(view).toMatchObject({ version: { id: 'v1', number: 1 }, position: { label: 'Trang 3' }, content: 'Original V1' });
  expect(JSON.stringify(view)).not.toContain('storage_key');
  expect(JSON.stringify(owned.mock.calls[0])).toContain('student');
  expect((await studentSourceService.downloadSource('student', 'segment')).buffer.toString()).toBe('V1');
  expect(open).toHaveBeenCalledWith('v1.pdf');
});
it('denies another class even when a caller knows a segment ID', async () => {
  vi.spyOn(prisma.classroomEnrollment, 'findFirst').mockResolvedValue(null);
  await expect(studentSourceService.readSource('outsider', 'segment')).rejects.toMatchObject({ statusCode: 404 });
});
it('opens a current published source without requiring a historical reference', async () => {
  vi.spyOn(prisma.materialVersion, 'findFirst').mockResolvedValue({ id: 'v1' } as never);
  await expect(studentSourceService.readSource('student', 'segment')).resolves.toMatchObject({ segmentId: 'segment' });
});

it.each(['DRAFT', 'ARCHIVED'])('denies uncited %s materials and missing/unprocessed segments', async (status) => {
  vi.spyOn(prisma.materialSegment, 'findUnique').mockResolvedValue({
    ...source, materialVersion: { ...source.materialVersion, material: { ...source.materialVersion.material, status } },
  } as never);
  await expect(studentSourceService.readSource('student', 'segment')).rejects.toMatchObject({ statusCode: 404 });
  vi.spyOn(prisma.materialSegment, 'findUnique').mockResolvedValue(null);
  await expect(studentSourceService.readSource('student', 'missing')).rejects.toMatchObject({ statusCode: 404 });
  vi.spyOn(prisma.materialSegment, 'findUnique').mockResolvedValue({ ...source, processing_status: 'FAILED' } as never);
  await expect(studentSourceService.readSource('student', 'segment')).rejects.toMatchObject({ statusCode: 404 });
});
it('scopes every retained-reference path to the owning student and the source subject', async () => {
  const reference = vi.spyOn(prisma.materialSegment, 'findFirst').mockResolvedValue(null);
  await expect(studentSourceService.readSource('student-B', 'segment')).rejects.toMatchObject({ statusCode: 404 });
  expect(reference).toHaveBeenCalledWith({ where: { id: 'segment', OR: [
    { questionCitations: { some: { question: { lesson_id: 'l', OR: [
      { practiceSession: { student_id: 'student-B', classroom_subject_id: 'cs' } },
      { exerciseActivity: { activity: { classroom_subject_id: 'cs', published_at: { not: null }, status: { in: ['PUBLISHED', 'CLOSED'] } } } },
    ] } } } },
    { answerCitations: { some: { answer: { question: { lesson_id: 'l' }, OR: [
      { exerciseSubmission: { student_id: 'student-B', activity: { activity: { classroom_subject_id: 'cs' } } } },
      { practiceSession: { student_id: 'student-B', classroom_subject_id: 'cs' } },
    ] } } } },
    { messageCitations: { some: { message: { attributed_classroom_subject_id: 'cs', turn: { conversation: { student_id: 'student-B' } } } } } },
  ] }, select: { id: true } });
});
it('keeps a cited archived source readable even when its original file is missing', async () => {
  vi.spyOn(prisma.materialSegment, 'findUnique').mockResolvedValue({
    ...source, materialVersion: { ...source.materialVersion, material: { ...source.materialVersion.material, status: 'ARCHIVED' } },
  } as never);
  vi.spyOn(prisma.materialSegment, 'findFirst').mockResolvedValue({ id: 'segment' } as never);
  vi.spyOn(defaultStorageProvider, 'open').mockRejectedValue(new Error('File unavailable'));
  await expect(studentSourceService.downloadSource('student', 'segment')).rejects.toThrow('File unavailable');
  await expect(studentSourceService.readSource('student', 'segment')).resolves.toMatchObject({ content: 'Original V1', version: { number: 1 } });
});

it('retains the exact filename of an old cited version after replacement', async () => {
  vi.spyOn(prisma.materialSegment, 'findUnique').mockResolvedValue({ ...source, materialVersion: { ...source.materialVersion, file_name: 'V1 original.pdf', material: { ...source.materialVersion.material, file_name: 'Other label.docx' } } } as never);
  vi.spyOn(prisma.materialSegment, 'findFirst').mockResolvedValue({ id: 'segment' } as never);
  vi.spyOn(defaultStorageProvider, 'open').mockResolvedValue(Buffer.from('V1'));
  await expect(studentSourceService.readSource('s', 'segment')).resolves.toMatchObject({ material: { name: 'V1 original.pdf' } });
  await expect(studentSourceService.downloadSource('s', 'segment')).resolves.toMatchObject({ fileName: 'V1 original.pdf' });
});
