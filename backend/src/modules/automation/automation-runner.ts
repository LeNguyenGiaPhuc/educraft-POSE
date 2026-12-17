import type { AutomationPassResult } from './automation-worker.js';
import { runAutomationPass } from './automation-worker.js';

export interface AutomationRunnerOptions {
  enabled: boolean;
  intervalMs: number;
  batchSize: number;
  leaseMs: number;
  runPass?: (
    options: { limit: number; leaseMs: number }
  ) => Promise<AutomationPassResult | undefined>;
  onError?: (error: unknown) => void;
}

export interface AutomationRunner {
  stop(): Promise<void>;
}

export function startAutomationRunner(options: AutomationRunnerOptions): AutomationRunner {
  let stopped = !options.enabled;
  let timer: NodeJS.Timeout | undefined;
  let activePass: Promise<void> | undefined;
  const executePass = options.runPass ?? runAutomationPass;

  const scheduleNext = () => {
    if (stopped) return;
    timer = setTimeout(() => {
      timer = undefined;
      startPass();
    }, options.intervalMs);
    timer.unref();
  };

  const startPass = () => {
    if (stopped || activePass) return;
    activePass = (async () => {
      try {
        await executePass({ limit: options.batchSize, leaseMs: options.leaseMs });
      } catch (error) {
        if (options.onError) {
          options.onError(error);
        } else {
          console.error('[Automation] Worker pass failed', error);
        }
      } finally {
        activePass = undefined;
        scheduleNext();
      }
    })();
  };

  if (options.enabled) {
    startPass();
  }

  return {
    async stop(): Promise<void> {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
      }
      await activePass;
    },
  };
}
