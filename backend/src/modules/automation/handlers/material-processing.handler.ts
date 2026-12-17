import { AutomationHandlerError, type AutomationHandler } from '../automation-handler.js';
import {
  materialProcessingPayloadSchema,
  type MaterialProcessingPayload,
} from '../automation-job.payloads.js';
import { defaultStorageProvider } from '../../storage/storage-factory.js';
import { defaultAiProcessingProvider } from '../../teacher/materials/ai-processing.provider.js';
import { materialRepository } from '../../teacher/materials/material.repository.js';
import { enqueueJob } from '../automation-job.repository.js';
import { registerReconciliationStep } from '../automation-reconciliation.js';
import { registerAutomationHandler } from '../automation-registry.js';

export const materialProcessingHandler: AutomationHandler<MaterialProcessingPayload> = {
  schema: materialProcessingPayloadSchema,

  async run(payload) {
    const version = await materialRepository.findVersionForAutomation(payload.versionId);
    if (!version || version.material_id !== payload.materialId) return;
    if (version.material.status === 'ARCHIVED') return;
    if (version.material.versions[0]?.id !== version.id) return;

    const attemptId = await materialRepository.claimProcessingAttempt(version.id);
    if (!attemptId) {
      throw new AutomationHandlerError('MATERIAL_PROCESSING_CLAIM_UNAVAILABLE', true);
    }

    let buffer: Buffer;
    try {
      buffer = await defaultStorageProvider.open(version.storage_key);
    } catch (error) {
      await materialRepository.updateClaimedVersionProcessing(version.id, attemptId, 'FAILED');
      throw new AutomationHandlerError('MATERIAL_STORAGE_OBJECT_MISSING', false, { cause: error });
    }

    try {
      const result = await defaultAiProcessingProvider.process({
        materialVersionId: version.id,
        fileName: version.file_name ?? version.material.file_name,
        mimeType: version.mime_type,
        buffer,
      });

      if (result.status === 'PROCESSED') {
        await materialRepository.updateClaimedVersionProcessing(
          version.id,
          attemptId,
          'PROCESSED',
          result.segments ?? []
        );
        return;
      }

      await materialRepository.updateClaimedVersionProcessing(
        version.id,
        attemptId,
        result.status
      );
      throw new AutomationHandlerError(
        result.status === 'PENDING' ? 'MATERIAL_PROCESSING_PENDING' : 'MATERIAL_PROCESSING_FAILED',
        result.status === 'PENDING'
      );
    } catch (error) {
      if (error instanceof AutomationHandlerError && error.code.startsWith('MATERIAL_PROCESSING_')) {
        throw error;
      }
      await materialRepository
        .updateClaimedVersionProcessing(version.id, attemptId, 'FAILED')
        .catch(() => {});
      if (error instanceof AutomationHandlerError) throw error;
      const code = error instanceof Error && 'code' in error && typeof error.code === 'string'
        ? error.code
        : 'MATERIAL_PROCESSING_PROVIDER_ERROR';
      throw new AutomationHandlerError(code, code.includes('RETRYABLE'), { cause: error });
    }
  },
};

export function registerMaterialProcessingAutomation(): void {
  registerAutomationHandler('MATERIAL_PROCESSING', materialProcessingHandler);
  registerReconciliationStep('material-processing-v1', async ({ cursor, batchSize, tx }) => {
    const versions = await tx.materialVersion.findMany({
      where: {
        processing_status: 'PENDING',
        ...(cursor ? { id: { gt: cursor } } : {}),
        material: { status: { not: 'ARCHIVED' } },
      },
      orderBy: { id: 'asc' },
      take: batchSize,
      include: {
        material: {
          select: {
            id: true,
            versions: {
              orderBy: { version_no: 'desc' },
              take: 1,
              select: { id: true },
            },
          },
        },
      },
    });

    for (const version of versions) {
      if (version.material.versions[0]?.id !== version.id) continue;
      await enqueueJob(tx, {
        type: 'MATERIAL_PROCESSING',
        dedupeKey: `material-processing:${version.id}`,
        payload: {
          schemaVersion: 1,
          materialId: version.material.id,
          versionId: version.id,
        },
        priority: 20,
      });
    }

    return {
      nextCursor: versions.length === batchSize ? versions.at(-1)?.id ?? null : null,
      processed: versions.length,
    };
  });
}
