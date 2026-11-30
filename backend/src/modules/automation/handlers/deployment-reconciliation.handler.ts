import { z } from 'zod';
import type { AutomationHandler } from '../automation-handler.js';
import type { ReconciliationPayload } from '../automation-reconciliation.js';
import { runReconciliationBatch } from '../automation-reconciliation.js';
import { registerAutomationHandler } from '../automation-registry.js';

const reconciliationPayloadSchema = z.object({
  schemaVersion: z.literal(1),
  step: z.string().trim().min(1),
  cursor: z.string().nullable(),
  batchSize: z.number().int().min(1).max(500),
});

const deploymentReconciliationHandler: AutomationHandler<ReconciliationPayload> = {
  schema: reconciliationPayloadSchema,
  async run(payload) {
    await runReconciliationBatch(payload);
  },
};

export function registerDeploymentReconciliationHandler(): void {
  registerAutomationHandler('DEPLOYMENT_RECONCILIATION', deploymentReconciliationHandler);
}
