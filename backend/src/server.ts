import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './lib/prisma.js';
import { registerAutomationHandlers } from './modules/automation/register-automation.js';
import { enqueueDeploymentReconciliation } from './modules/automation/automation-reconciliation.js';
import { startAutomationRunner } from './modules/automation/automation-runner.js';

export async function startServer(): Promise<void> {
  registerAutomationHandlers();
  if (env.AUTOMATION_ENABLED) {
    await enqueueDeploymentReconciliation();
  }
  const automationRunner = startAutomationRunner({
    enabled: env.AUTOMATION_ENABLED,
    intervalMs: env.AUTOMATION_INTERVAL_MS,
    batchSize: env.AUTOMATION_BATCH_SIZE,
    leaseMs: env.AUTOMATION_LEASE_MS,
  });
  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(`EduCraft Backend running on port ${env.PORT} in ${env.NODE_ENV} mode`);
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}. Shutting down gracefully...`);
    server.close(async () => {
      await automationRunner.stop();
      await prisma.$disconnect();
      console.log('HTTP server closed, database disconnected.');
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

if (process.env.NODE_ENV !== 'test') {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
