import {
  BadRequestError,
  NotFoundError,
} from '../../../shared/errors/app-error.js';
import { defaultStorageProvider } from '../../storage/storage-factory.js';
import {
  generateStorageKey,
  normalizeUploadFileName,
  validateMaterialFile,
} from '../../storage/file-validation.js';
import { requireAssignedSubject } from '../access/teacher-subject.policy.js';
import { materialRepository } from './material.repository.js';

type CreatedMaterial = Awaited<ReturnType<typeof materialRepository.createMaterialWithVersion>>;
type CreatedMaterialVersion = Awaited<ReturnType<typeof materialRepository.createNewVersion>>;

export const materialService = {
  async uploadMaterial(params: {
    lessonId: string;
    teacherId: string;
    file: {
      originalname: string;
      mimetype: string;
      size: number;
      buffer: Buffer;
    };
  }) {
    const fileName = normalizeUploadFileName(params.file.originalname);
    const file = { ...params.file, originalname: fileName };

    // 1. File validation
    const validation = validateMaterialFile(file);
    if (!validation.isValid) {
      throw new BadRequestError(validation.error || 'File không hợp lệ');
    }

    // 2. Verify lesson & assignment
    const lesson = await materialRepository.findLessonWithClassroomSubject(params.lessonId);
    if (!lesson) {
      throw new NotFoundError('Không tìm thấy bài học');
    }

    await requireAssignedSubject(params.teacherId, lesson.classroom_subject_id, {
      allowArchived: false,
    });

    // 3. Storage put
    const storageKey = generateStorageKey(fileName);
    await defaultStorageProvider.put(storageKey, params.file.buffer, params.file.mimetype);

    // 4. DB insert with compensation
    let created: CreatedMaterial;
    try {
      created = await materialRepository.createMaterialWithVersion({
        lessonId: params.lessonId,
        fileName,
        teacherId: params.teacherId,
        storageKey,
        mimeType: params.file.mimetype,
        byteSize: BigInt(params.file.size),
      });

    } catch (err) {
      // Storage compensation: remove uploaded file if DB insertion failed
      await defaultStorageProvider.delete(storageKey).catch(() => {});
      throw err;
    }

    const version = created.versions[0];
    return {
      id: created.id,
      lessonId: created.lesson_id,
      fileName: created.file_name,
      status: created.status,
      latestVersion: {
        id: version.id,
        versionNo: version.version_no,
        byteSize: version.byte_size.toString(),
        mimeType: version.mime_type,
        processingStatus: version.processing_status,
        uploadedAt: version.uploaded_at
          ? version.uploaded_at.toISOString()
          : new Date().toISOString(),
      },
    };
  },

  async uploadNewVersion(params: {
    materialId: string;
    teacherId: string;
    file: {
      originalname: string;
      mimetype: string;
      size: number;
      buffer: Buffer;
    };
  }) {
    const fileName = normalizeUploadFileName(params.file.originalname);
    const file = { ...params.file, originalname: fileName };

    // 1. File validation
    const validation = validateMaterialFile(file);
    if (!validation.isValid) {
      throw new BadRequestError(validation.error || 'File không hợp lệ');
    }

    // 2. Verify material & assignment
    const material = await materialRepository.findMaterialWithLessonContext(params.materialId);
    if (!material) {
      throw new NotFoundError('Không tìm thấy học liệu');
    }

    await requireAssignedSubject(params.teacherId, material.lesson.classroom_subject_id, {
      allowArchived: false,
    });

    // 3. Storage put
    const storageKey = generateStorageKey(fileName);
    await defaultStorageProvider.put(storageKey, params.file.buffer, params.file.mimetype);

    // 4. DB insert with compensation
    let version: CreatedMaterialVersion;
    try {
      version = await materialRepository.createNewVersion({
        materialId: params.materialId,
        teacherId: params.teacherId,
        fileName,
        storageKey,
        mimeType: params.file.mimetype,
        byteSize: BigInt(params.file.size),
      });
    } catch (err) {
      await defaultStorageProvider.delete(storageKey).catch(() => {});
      throw err;
    }

    return {
      id: version.id,
      materialId: version.material_id,
      fileName: normalizeUploadFileName(version.file_name ?? fileName),
      versionNo: version.version_no,
      byteSize: version.byte_size.toString(),
      mimeType: version.mime_type,
      processingStatus: version.processing_status,
      uploadedAt: version.uploaded_at
        ? version.uploaded_at.toISOString()
        : new Date().toISOString(),
    };
  },

  async retryProcessing(materialId: string, teacherId: string) {
    const material = await materialRepository.findMaterialWithLessonContext(materialId);
    if (!material) {
      throw new NotFoundError('Không tìm thấy học liệu');
    }

    await requireAssignedSubject(teacherId, material.lesson.classroom_subject_id, {
      allowArchived: false,
    });

    if (material.status === 'ARCHIVED') {
      throw new BadRequestError('Không thể xử lý lại học liệu đã lưu trữ');
    }

    const latest = material.versions[0];
    if (!latest) {
      throw new NotFoundError('Không tìm thấy phiên bản học liệu');
    }

    if (latest.processing_status !== 'FAILED') {
      throw new BadRequestError('Chỉ có thể xử lý lại học liệu bị lỗi');
    }

    await materialRepository.retryFailedVersionProcessing(latest.id);

    return {
      materialId: material.id,
      versionId: latest.id,
      versionNo: latest.version_no,
      processingStatus: 'PENDING' as const,
    };
  },

  async archiveMaterial(materialId: string, teacherId: string) {
    const material = await materialRepository.findMaterialWithLessonContext(materialId);
    if (!material) {
      throw new NotFoundError('Không tìm thấy học liệu');
    }

    await requireAssignedSubject(teacherId, material.lesson.classroom_subject_id, {
      allowArchived: false,
    });

    const archived = await materialRepository.archiveMaterial(materialId, teacherId);
    return {
      id: archived.id,
      status: archived.status,
    };
  },

  async downloadMaterial(materialId: string, teacherId: string) {
    const material = await materialRepository.findMaterialWithLessonContext(materialId);
    if (!material) {
      throw new NotFoundError('Không tìm thấy học liệu');
    }

    await requireAssignedSubject(teacherId, material.lesson.classroom_subject_id, {
      allowArchived: true,
    });

    const activeVersion = material.activeVersion;
    if (activeVersion?.processing_status !== 'PROCESSED') {
      throw new NotFoundError('Không tìm thấy tệp đính kèm của học liệu');
    }

    const buffer = await defaultStorageProvider.open(activeVersion.storage_key);

    return {
      buffer,
      fileName: normalizeUploadFileName(activeVersion.file_name ?? material.file_name),
      mimeType: activeVersion.mime_type,
    };
  },
};
