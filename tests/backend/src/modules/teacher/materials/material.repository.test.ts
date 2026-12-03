import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../../../../../../backend/src/lib/prisma.js';
import * as teacherPolicy from '../../../../../../backend/src/modules/teacher/access/teacher-subject.policy.js';
import { materialRepository } from '../../../../../../backend/src/modules/teacher/materials/material.repository.js';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from '../../../../../../backend/src/shared/errors/app-error.js';

describe('materialRepository processing claims', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('returns no claim when another processing attempt is still active', async () => {
    const updateMany = vi
      .spyOn(prisma.materialVersion, 'updateMany')
      .mockResolvedValue({ count: 0 });

    await expect(materialRepository.claimProcessingAttempt('version-1')).resolves.toBeNull();

    expect(updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        id: 'version-1',
        OR: expect.arrayContaining([
          expect.objectContaining({ processing_status: 'PROCESSING' }),
        ]),
      }),
      data: expect.objectContaining({
        processing_status: 'PROCESSING',
        processing_attempt_id: expect.any(String),
        processing_started_at: expect.any(Date),
      }),
    }));
  });

  it('does not change segments when a stale attempt finishes after claim replacement', async () => {
    const mockTx = {
      materialVersion: {
        findUnique: vi.fn().mockResolvedValue({ material_id: 'material-1' }),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      materialSegment: {
        deleteMany: vi.fn(),
        createMany: vi.fn(),
      },
      learningMaterial: {
        update: vi.fn(),
      },
    };

    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback(mockTx));

    await expect(
      materialRepository.updateClaimedVersionProcessing(
        'version-1',
        'old-attempt',
        'PROCESSED',
        [],
      )
    ).rejects.toThrow(ConflictError);

    expect(mockTx.materialSegment.deleteMany).not.toHaveBeenCalled();
    expect(mockTx.learningMaterial.update).not.toHaveBeenCalled();
  });

  it('uses readable errors when promoting a missing or unprocessed version', async () => {
    const findUnique = vi.fn();
    const mockTx = {
      materialVersion: { findUnique },
      learningMaterial: { update: vi.fn() },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback(mockTx));

    findUnique.mockResolvedValueOnce(null);
    await expect(materialRepository.promoteMaterialVersion('missing')).rejects.toThrow(
      new NotFoundError('Không tìm thấy phiên bản học liệu')
    );

    findUnique.mockResolvedValueOnce({
      id: 'version-1',
      material_id: 'material-1',
      processing_status: 'PENDING',
    });
    await expect(materialRepository.promoteMaterialVersion('version-1')).rejects.toThrow(
      new BadRequestError('Chỉ có thể chọn phiên bản đã xử lý thành công')
    );
  });

  it('prevents the legacy promotion helper from publishing a replacement', async () => {
    const tx = {
      materialVersion: { findUnique: vi.fn().mockResolvedValue({ id: 'v2', material_id: 'm', processing_status: 'PROCESSED' }) },
      learningMaterial: { updateMany: vi.fn().mockResolvedValue({ count: 0 }), update: vi.fn() },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback(tx));
    await expect(materialRepository.promoteMaterialVersion('v2')).rejects.toThrow(BadRequestError);
    expect(tx.learningMaterial.update).not.toHaveBeenCalled();
  });

  it('does not promote a processed replacement over a published version', async () => {
    const tx = {
      materialVersion: {
        findUnique: vi.fn().mockResolvedValue({ material_id: 'material-1' }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        findFirst: vi.fn().mockResolvedValue({ id: 'version-2' }),
      },
      materialSegment: { deleteMany: vi.fn(), createMany: vi.fn() },
      learningMaterial: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
    };
    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback(tx));
    await materialRepository.updateClaimedVersionProcessing('version-2', 'attempt', 'PROCESSED', []);
    expect(tx.learningMaterial.updateMany).toHaveBeenCalledWith({
      where: { id: 'material-1', status: 'DRAFT' },
      data: { active_version_id: 'version-2' },
    });
  });
});

it('rechecks material state after waiting for the shared publication lock', async () => {
  const tx = {
    $queryRaw: vi.fn(),
    learningMaterial: { findUnique: vi.fn()
      .mockResolvedValueOnce({ status: 'PUBLISHED', lesson_id: 'lesson', lesson: { classroom_subject_id: 'cs' } })
      .mockResolvedValueOnce({ status: 'ARCHIVED' }) },
    materialVersion: { findFirst: vi.fn().mockResolvedValue({ version_no: 1 }), create: vi.fn().mockResolvedValue({ id: 'v2' }) },
    automationJob: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
  };
  vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback(tx));
  vi.spyOn(teacherPolicy, 'requireAssignedSubjectForMutation').mockResolvedValue({} as never);
  await expect(materialRepository.createNewVersion({ materialId: 'm', teacherId: 'teacher', fileName: 'V2.pdf', storageKey: 'v2', mimeType: 'application/pdf', byteSize: 10n })).rejects.toThrow(BadRequestError);
  expect(tx.materialVersion.create).not.toHaveBeenCalled();
});

it.each(['PROCESSED', 'FAILED', 'PENDING'] as const)('legacy processing does not publish or overwrite the published pointer: %s', async (status) => {
  const tx = {
    materialVersion: { update: vi.fn().mockResolvedValue({ id: 'v2', material_id: 'm' }) },
    materialSegment: { deleteMany: vi.fn(), createMany: vi.fn() },
    learningMaterial: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
  };
  vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback(tx));
  await materialRepository.updateVersionProcessing('v2', status, []);
  expect(tx.materialVersion.update).toHaveBeenCalledWith({ where: { id: 'v2' }, data: { processing_status: status } });
  if (status === 'PROCESSED') expect(tx.learningMaterial.updateMany).toHaveBeenCalledWith({ where: { id: 'm', status: 'DRAFT' }, data: { active_version_id: 'v2' } });
  else expect(tx.learningMaterial.updateMany).not.toHaveBeenCalled();
});

it('persists the uploaded name on the new version without renaming older versions', async () => {
  vi.restoreAllMocks();
  const tx = {
    $queryRaw: vi.fn(),
    learningMaterial: { findUnique: vi.fn().mockResolvedValue({ status: 'PUBLISHED', lesson_id: 'lesson', lesson: { classroom_subject_id: 'cs' } }), update: vi.fn() },
    materialVersion: { findFirst: vi.fn().mockResolvedValue({ version_no: 1 }), create: vi.fn().mockResolvedValue({ id: 'v2' }) },
    automationJob: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
  };
  vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback(tx));
  vi.spyOn(teacherPolicy, 'requireAssignedSubjectForMutation').mockResolvedValue({} as never);
  await materialRepository.createNewVersion({ materialId: 'm', teacherId: 'teacher', fileName: 'Bài mới.pdf', storageKey: 'v2.pdf', mimeType: 'application/pdf', byteSize: 10n });
  expect(tx.materialVersion.create).toHaveBeenCalledWith({ data: { material_id: 'm', version_no: 2, file_name: 'Bài mới.pdf', storage_key: 'v2.pdf', mime_type: 'application/pdf', byte_size: 10n, processing_status: 'PENDING' } });
  expect(tx.learningMaterial.update).not.toHaveBeenCalled();
});
