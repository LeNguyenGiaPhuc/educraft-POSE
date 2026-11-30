import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startAutomationRunner } from '../../../../../backend/src/modules/automation/automation-runner.ts';

async function flushPromises(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe('automation runner', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not start passes when disabled', async () => {
    const runPass = vi.fn();
    const runner = startAutomationRunner({
      enabled: false,
      intervalMs: 1_000,
      batchSize: 10,
      leaseMs: 30_000,
      runPass,
    });

    await vi.advanceTimersByTimeAsync(5_000);
    expect(runPass).not.toHaveBeenCalled();
    await runner.stop();
  });

  it('never overlaps passes and schedules the next pass only after completion', async () => {
    let finishFirstPass: (() => void) | undefined;
    const firstPass = new Promise<void>((resolve) => {
      finishFirstPass = resolve;
    });
    const runPass = vi
      .fn()
      .mockReturnValueOnce(firstPass)
      .mockResolvedValue({ claimed: 0, succeeded: 0, retried: 0, failed: 0, leaseLost: 0 });
    const runner = startAutomationRunner({
      enabled: true,
      intervalMs: 1_000,
      batchSize: 10,
      leaseMs: 30_000,
      runPass,
    });

    await flushPromises();
    expect(runPass).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(runPass).toHaveBeenCalledTimes(1);

    finishFirstPass?.();
    await flushPromises();
    await vi.advanceTimersByTimeAsync(999);
    expect(runPass).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(runPass).toHaveBeenCalledTimes(2);

    await runner.stop();
  });

  it('unrefs the scheduled timer so it cannot keep Node alive', async () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    const runner = startAutomationRunner({
      enabled: true,
      intervalMs: 1_000,
      batchSize: 10,
      leaseMs: 30_000,
      runPass: vi.fn().mockResolvedValue({
        claimed: 0,
        succeeded: 0,
        retried: 0,
        failed: 0,
        leaseLost: 0,
      }),
    });

    await flushPromises();
    const timers = vi.getTimerCount();
    expect(timers).toBe(1);
    const scheduledTimer = setTimeoutSpy.mock.results.at(-1)?.value as NodeJS.Timeout;
    expect(scheduledTimer.hasRef()).toBe(false);

    await runner.stop();
    setTimeoutSpy.mockRestore();
  });

  it('waits for an active pass and prevents later passes during stop', async () => {
    let finishPass: (() => void) | undefined;
    const activePass = new Promise<void>((resolve) => {
      finishPass = resolve;
    });
    const runPass = vi.fn().mockReturnValue(activePass);
    const runner = startAutomationRunner({
      enabled: true,
      intervalMs: 1_000,
      batchSize: 10,
      leaseMs: 30_000,
      runPass,
    });
    await flushPromises();

    let stopped = false;
    const stopPromise = runner.stop().then(() => {
      stopped = true;
    });
    await flushPromises();
    expect(stopped).toBe(false);

    finishPass?.();
    await stopPromise;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(runPass).toHaveBeenCalledTimes(1);
  });
});
