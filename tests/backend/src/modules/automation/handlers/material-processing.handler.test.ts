import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AutomationHandlerError } from '../../../../../../backend/src/modules/automation/automation-handler.js';
import { materialProcessingHandler } from '../../../../../../backend/src/modules/automation/handlers/material-processing.handler.ts';
import { defaultStorageProvider } from '../../../../../../backend/src/modules/storage/storage-factory.js';
import { defaultAiProcessingProvider } from '../../../../../../backend/src/modules/teacher/materials/ai-processing.provider.js';
import { materialRepository } from '../../../../../../backend/src/modules/teacher/materials/material.repository.js';

const payload = { schemaVersion: 1 as const, materialId: 'mat-1', versionId: 'ver-1' };
const context = { jobId: 'job-1', attemptCount: 1, now: new Date('2026-11-29T12:00:00Z') };

function currentVersion(overrides: Record<string, unknown> = {}) {
  return {
    id: 'ver-1',
    material_id: 'mat-1',
    storage_key: 'material.pdf',
    mime_type: 'application/pdf',
    processing_status: 'PENDING',
    material: {
      id: 'mat-1',
      file_name: 'material.pdf',
      status: 'DRAFT',
      versions: [{ id: 'ver-1' }],
    },
    ...overrides,
  };
}

describe('materialProcessingHandler', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('extracts and persists segments for the current material version', async () => {
    vi.spyOn(materialRepository, 'findVersionForAutomation').mockResolvedValue(currentVersion({ file_name: 'Replacement.pdf' }) as never);
    vi.spyOn(materialRepository, 'claimProcessingAttempt').mockResolvedValue('attempt-1');
    const buffer = Buffer.from('pdf');
    vi.spyOn(defaultStorageProvider, 'open').mockResolvedValue(buffer);
    const segments = [{
      positionType: 'PAGE' as const,
      positionIndex: 1,
      positionLabel: 'Trang 1',
      ordinal: 1,
      content: 'Nội dung',
    }];
    vi.spyOn(defaultAiProcessingProvider, 'process').mockResolvedValue({ status: 'PROCESSED', segments });
    const persist = vi.spyOn(materialRepository, 'updateClaimedVersionProcessing').mockResolvedValue({ applied: true });

    await materialProcessingHandler.run(payload, context);

    expect(defaultAiProcessingProvider.process).toHaveBeenCalledWith({
      materialVersionId: 'ver-1',
      fileName: 'Replacement.pdf',
      mimeType: 'application/pdf',
      buffer,
    });
    expect(persist).toHaveBeenCalledWith('ver-1', 'attempt-1', 'PROCESSED', segments);
  });

  it.each([
    ['ARCHIVED', [{ id: 'ver-1' }]],
    ['DRAFT', [{ id: 'ver-2' }]],
  ])('does nothing for archived material or a stale older version', async (status, versions) => {
    vi.spyOn(materialRepository, 'findVersionForAutomation').mockResolvedValue(currentVersion({
      material: { id: 'mat-1', file_name: 'material.pdf', status, versions },
    }) as never);
    const claim = vi.spyOn(materialRepository, 'claimProcessingAttempt');

    await materialProcessingHandler.run(payload, context);

    expect(claim).not.toHaveBeenCalled();
  });

  it('marks the version failed and fails permanently when the storage object is missing', async () => {
    vi.spyOn(materialRepository, 'findVersionForAutomation').mockResolvedValue(currentVersion() as never);
    vi.spyOn(materialRepository, 'claimProcessingAttempt').mockResolvedValue('attempt-1');
    vi.spyOn(defaultStorageProvider, 'open').mockRejectedValue(new Error('missing'));
    const persist = vi.spyOn(materialRepository, 'updateClaimedVersionProcessing').mockResolvedValue({ applied: true });

    await expect(materialProcessingHandler.run(payload, context)).rejects.toEqual(
      expect.objectContaining<Partial<AutomationHandlerError>>({
        code: 'MATERIAL_STORAGE_OBJECT_MISSING',
        retryable: false,
      })
    );
    expect(persist).toHaveBeenCalledWith('ver-1', 'attempt-1', 'FAILED');
  });

  it('marks the version failed and preserves provider retryability', async () => {
    vi.spyOn(materialRepository, 'findVersionForAutomation').mockResolvedValue(currentVersion() as never);
    vi.spyOn(materialRepository, 'claimProcessingAttempt').mockResolvedValue('attempt-1');
    vi.spyOn(defaultStorageProvider, 'open').mockResolvedValue(Buffer.from('pdf'));
    vi.spyOn(defaultAiProcessingProvider, 'process').mockRejectedValue(
      new AutomationHandlerError('AI_PROVIDER_RETRYABLE', true)
    );
    const persist = vi.spyOn(materialRepository, 'updateClaimedVersionProcessing').mockResolvedValue({ applied: true });

    await expect(materialProcessingHandler.run(payload, context)).rejects.toEqual(
      expect.objectContaining<Partial<AutomationHandlerError>>({ retryable: true })
    );
    expect(persist).toHaveBeenCalledWith('ver-1', 'attempt-1', 'FAILED');
  });
});
