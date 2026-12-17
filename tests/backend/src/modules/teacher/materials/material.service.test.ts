import { describe, it, expect, vi, beforeEach } from 'vitest';
import { materialService } from '../../../../../../backend/src/modules/teacher/materials/material.service.js';
import { materialRepository } from '../../../../../../backend/src/modules/teacher/materials/material.repository.js';
import { defaultStorageProvider } from '../../../../../../backend/src/modules/storage/storage-factory.js';
import { defaultAiProcessingProvider } from '../../../../../../backend/src/modules/teacher/materials/ai-processing.provider.js';
import * as teacherSubjectPolicy from '../../../../../../backend/src/modules/teacher/access/teacher-subject.policy.js';
import { ForbiddenError } from '../../../../../../backend/src/shared/errors/app-error.js';

describe('MaterialService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const mockPolicyCtx = {
    classroomSubjectId: 'cs-1',
    classroomId: 'cls-1',
    classroomName: '11A1',
    classroomStatus: 'ACTIVE' as const,
    academicYear: '2026-2027',
    gradeLevel: 11,
    subjectId: 'sub-history',
    subjectName: 'Lịch sử',
    teacherId: 'teacher-1',
  };

  describe('uploadMaterial', () => {
    it('saves file and creates DB records, rolling back storage if DB throws', async () => {
      vi.spyOn(materialRepository, 'findLessonWithClassroomSubject').mockResolvedValue({
        id: 'lesson-1',
        classroom_subject_id: 'cs-1',
        classroomSubject: { id: 'cs-1', teacher_id: 'teacher-1' },
      } as any);

      vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubject').mockResolvedValue(mockPolicyCtx);

      vi.spyOn(defaultStorageProvider, 'put').mockResolvedValue();
      const deleteSpy = vi.spyOn(defaultStorageProvider, 'delete').mockResolvedValue();

      // Simulate DB failure
      vi.spyOn(materialRepository, 'createMaterialWithVersion').mockRejectedValue(
        new Error('DB Connection Timeout')
      );

      await expect(
        materialService.uploadMaterial({
          lessonId: 'lesson-1',
          teacherId: 'teacher-1',
          file: {
            originalname: 'bai_hoc.pdf',
            mimetype: 'application/pdf',
            size: 100,
            buffer: Buffer.from('%PDF-1.4 test'),
          },
        })
      ).rejects.toThrow('DB Connection Timeout');

      // Verify compensation: file in storage was cleaned up!
      expect(deleteSpy).toHaveBeenCalled();
    });

    it('successfully uploads material and returns DTO', async () => {
      vi.spyOn(materialRepository, 'findLessonWithClassroomSubject').mockResolvedValue({
        id: 'lesson-1',
        classroom_subject_id: 'cs-1',
        classroomSubject: { id: 'cs-1', teacher_id: 'teacher-1' },
      } as any);

      vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubject').mockResolvedValue(mockPolicyCtx);
      vi.spyOn(defaultStorageProvider, 'put').mockResolvedValue();

      vi.spyOn(materialRepository, 'createMaterialWithVersion').mockResolvedValue({
        id: 'mat-1',
        lesson_id: 'lesson-1',
        file_name: 'bai_hoc.pdf',
        status: 'DRAFT',
        versions: [
          {
            id: 'ver-1',
            version_no: 1,
            byte_size: BigInt(100),
            mime_type: 'application/pdf',
            processing_status: 'PENDING',
            uploaded_at: new Date('2026-11-01'),
          },
        ],
      } as any);

      const res = await materialService.uploadMaterial({
        lessonId: 'lesson-1',
        teacherId: 'teacher-1',
        file: {
          originalname: 'bai_hoc.pdf',
          mimetype: 'application/pdf',
          size: 100,
          buffer: Buffer.from('%PDF-1.4 test'),
        },
      });

      expect(res.id).toBe('mat-1');
      expect(res.fileName).toBe('bai_hoc.pdf');
      expect(res.latestVersion.versionNo).toBe(1);
      expect(res.latestVersion.processingStatus).toBe('PENDING');
    });

    it('returns pending immediately without calling the AI provider inline', async () => {
      vi.spyOn(materialRepository, 'findLessonWithClassroomSubject').mockResolvedValue({
        id: 'lesson-1',
        classroom_subject_id: 'cs-1',
        classroomSubject: { id: 'cs-1', teacher_id: 'teacher-1' },
      } as any);
      vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubject').mockResolvedValue(mockPolicyCtx);
      vi.spyOn(defaultStorageProvider, 'put').mockResolvedValue();
      vi.spyOn(materialRepository, 'createMaterialWithVersion').mockResolvedValue({
        id: 'mat-1',
        lesson_id: 'lesson-1',
        file_name: 'bai_hoc.pdf',
        status: 'DRAFT',
        versions: [
          {
            id: 'ver-1',
            version_no: 1,
            byte_size: BigInt(100),
            mime_type: 'application/pdf',
            processing_status: 'PENDING',
            uploaded_at: new Date('2026-11-01'),
          },
        ],
      } as any);
      const processSpy = vi.spyOn(defaultAiProcessingProvider, 'process');

      const result = await materialService.uploadMaterial({
        lessonId: 'lesson-1',
        teacherId: 'teacher-1',
        file: {
          originalname: 'bai_hoc.pdf',
          mimetype: 'application/pdf',
          size: 100,
          buffer: Buffer.from('%PDF-1.4 test'),
        },
      });

      expect(processSpy).not.toHaveBeenCalled();
      expect(result.latestVersion.processingStatus).toBe('PENDING');
    });
  });

  describe('uploadNewVersion', () => {
    it('returns a new version as pending without calling the provider inline', async () => {
      vi.spyOn(materialRepository, 'findMaterialWithLessonContext').mockResolvedValue({
        id: 'mat-1',
        status: 'DRAFT',
        lesson: { classroom_subject_id: 'cs-1' },
        versions: [],
      } as any);
      vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubject').mockResolvedValue(mockPolicyCtx);
      vi.spyOn(defaultStorageProvider, 'put').mockResolvedValue();
      vi.spyOn(materialRepository, 'createNewVersion').mockResolvedValue({
        id: 'ver-2',
        material_id: 'mat-1',
        version_no: 2,
        byte_size: BigInt(120),
        mime_type: 'application/pdf',
        processing_status: 'PENDING',
        uploaded_at: new Date('2026-11-02'),
      } as any);
      const processSpy = vi.spyOn(defaultAiProcessingProvider, 'process');

      const result = await materialService.uploadNewVersion({
        materialId: 'mat-1',
        teacherId: 'teacher-1',
        file: {
          originalname: 'bai_hoc_v2.pdf',
          mimetype: 'application/pdf',
          size: 120,
          buffer: Buffer.from('%PDF-1.4 version 2'),
        },
      });

      expect(processSpy).not.toHaveBeenCalled();
      expect(result.processingStatus).toBe('PENDING');
      expect(materialRepository.createNewVersion).toHaveBeenCalledWith(expect.objectContaining({ fileName: 'bai_hoc_v2.pdf' }));
    });
  });

  describe('downloadMaterial', () => {
    it('authorizes download for assigned teacher and returns buffer and metadata', async () => {
      vi.spyOn(materialRepository, 'findMaterialWithLessonContext').mockResolvedValue({
        id: 'mat-1',
        file_name: 'bai_hoc.pdf',
        lesson: {
          classroom_subject_id: 'cs-1',
        },
        activeVersion: {
          version_no: 1,
          storage_key: 'safe-key.pdf',
          mime_type: 'application/pdf',
          processing_status: 'PROCESSED',
        },
        versions: [
          {
            version_no: 1,
            storage_key: 'safe-key.pdf',
            mime_type: 'application/pdf',
          },
        ],
      } as any);

      vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubject').mockResolvedValue(mockPolicyCtx);
      const testBuffer = Buffer.from('%PDF-1.4 file content');
      vi.spyOn(defaultStorageProvider, 'open').mockResolvedValue(testBuffer);

      const download = await materialService.downloadMaterial('mat-1', 'teacher-1');
      expect(download.fileName).toBe('bai_hoc.pdf');
      expect(download.mimeType).toBe('application/pdf');
      expect(download.buffer.equals(testBuffer)).toBe(true);
    });

    it('rejects download if user is not assigned to the classroomSubject', async () => {
      vi.spyOn(materialRepository, 'findMaterialWithLessonContext').mockResolvedValue({
        id: 'mat-1',
        file_name: 'bai_hoc.pdf',
        lesson: {
          classroom_subject_id: 'cs-1',
        },
        versions: [{ version_no: 1, storage_key: 'key.pdf', mime_type: 'application/pdf' }],
      } as any);

      vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubject').mockRejectedValue(
        new ForbiddenError('Bạn không được phân công giảng dạy môn học này')
      );

      await expect(materialService.downloadMaterial('mat-1', 'teacher-intruder')).rejects.toThrow(
        ForbiddenError
      );
    });

    it('downloads the published active version instead of a pending replacement', async () => {
      vi.spyOn(materialRepository, 'findMaterialWithLessonContext').mockResolvedValue({
        id: 'mat-1',
        file_name: 'bai_hoc.pdf',
        lesson: { classroom_subject_id: 'cs-1' },
        activeVersion: {
          id: 'ver-1',
          storage_key: 'active-key.pdf',
          mime_type: 'application/pdf',
          processing_status: 'PROCESSED',
        },
        versions: [{
          id: 'ver-2',
          version_no: 2,
          storage_key: 'pending-key.pdf',
          mime_type: 'application/pdf',
          processing_status: 'PENDING',
        }],
      } as any);

      vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubject').mockResolvedValue(mockPolicyCtx);
      const testBuffer = Buffer.from('%PDF-1.4 active version');
      const openSpy = vi.spyOn(defaultStorageProvider, 'open').mockResolvedValue(testBuffer);

      await materialService.downloadMaterial('mat-1', 'teacher-1');

      expect(openSpy).toHaveBeenCalledWith('active-key.pdf');
      expect(openSpy).not.toHaveBeenCalledWith('pending-key.pdf');
    });
  });

  describe('retryProcessing', () => {
    it('returns a readable error when the material is missing', async () => {
      vi.spyOn(materialRepository, 'findMaterialWithLessonContext').mockResolvedValue(null);

      await expect(materialService.retryProcessing('missing', 'teacher-1')).rejects.toThrow(
        'Không tìm thấy học liệu'
      );
    });

    it('returns a readable error when the material is archived', async () => {
      vi.spyOn(materialRepository, 'findMaterialWithLessonContext').mockResolvedValue({
        id: 'mat-1',
        status: 'ARCHIVED',
        lesson: { classroom_subject_id: 'cs-1' },
        versions: [],
      } as any);
      vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubject').mockResolvedValue(mockPolicyCtx);

      await expect(materialService.retryProcessing('mat-1', 'teacher-1')).rejects.toThrow(
        'Không thể xử lý lại học liệu đã lưu trữ'
      );
    });

    it('requeues the latest failed version without running AI inside the HTTP request', async () => {
      vi.spyOn(materialRepository, 'findMaterialWithLessonContext').mockResolvedValue({
        id: 'mat-1',
        file_name: 'lesson.pdf',
        status: 'DRAFT',
        lesson: { classroom_subject_id: 'cs-1' },
        versions: [{
          id: 'ver-1',
          version_no: 1,
          storage_key: 'lesson.pdf',
          mime_type: 'application/pdf',
          processing_status: 'FAILED',
        }],
      } as any);
      vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubject').mockResolvedValue(mockPolicyCtx);
      const requeue = vi
        .spyOn(materialRepository, 'retryFailedVersionProcessing')
        .mockResolvedValue({ requeued: true });
      const openSpy = vi.spyOn(defaultStorageProvider, 'open').mockResolvedValue(Buffer.from('file'));
      const processSpy = vi.spyOn(defaultAiProcessingProvider, 'process');

      await expect(materialService.retryProcessing('mat-1', 'teacher-1')).resolves.toEqual({
        materialId: 'mat-1',
        versionId: 'ver-1',
        versionNo: 1,
        processingStatus: 'PENDING',
      });

      expect(requeue).toHaveBeenCalledWith('ver-1');
      expect(openSpy).not.toHaveBeenCalled();
      expect(processSpy).not.toHaveBeenCalled();
    });

    it('rejects retry while the version is merely pending', async () => {
      vi.spyOn(materialRepository, 'findMaterialWithLessonContext').mockResolvedValue({
        id: 'mat-1',
        status: 'DRAFT',
        lesson: { classroom_subject_id: 'cs-1' },
        versions: [{ id: 'ver-1', version_no: 1, processing_status: 'PENDING' }],
      } as any);
      vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubject').mockResolvedValue(mockPolicyCtx);

      await expect(materialService.retryProcessing('mat-1', 'teacher-1')).rejects.toThrow(
        'Chỉ có thể xử lý lại học liệu bị lỗi'
      );
    });

    it('rejects retry for an already processed version', async () => {
      vi.spyOn(materialRepository, 'findMaterialWithLessonContext').mockResolvedValue({
        id: 'mat-1',
        status: 'DRAFT',
        lesson: { classroom_subject_id: 'cs-1' },
        versions: [{
          id: 'ver-1',
          version_no: 1,
          storage_key: 'lesson.pdf',
          mime_type: 'application/pdf',
          processing_status: 'PROCESSED',
        }],
      } as any);
      vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubject').mockResolvedValue(mockPolicyCtx);

      await expect(materialService.retryProcessing('mat-1', 'teacher-1')).rejects.toThrow(
        'Chỉ có thể xử lý lại'
      );
    });
  });
});

it('downloads a published version with its own filename instead of the material label', async () => {
  vi.spyOn(materialRepository, 'findMaterialWithLessonContext').mockResolvedValue({ file_name: 'Original.docx', lesson: { classroom_subject_id: 'cs' }, activeVersion: { file_name: 'Replacement.pdf', storage_key: 'v2.pdf', mime_type: 'application/pdf', processing_status: 'PROCESSED' } } as never);
  vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubject').mockResolvedValue({} as never);
  vi.spyOn(defaultStorageProvider, 'open').mockResolvedValue(Buffer.from('V2'));
  await expect(materialService.downloadMaterial('m', 'teacher')).resolves.toMatchObject({ fileName: 'Replacement.pdf', buffer: Buffer.from('V2') });
});
