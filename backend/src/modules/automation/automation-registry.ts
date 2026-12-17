import type { AutomationJobType } from '@prisma/client';
import type { AutomationHandler } from './automation-handler.js';

const handlers = new Map<AutomationJobType, AutomationHandler<unknown>>();

export function registerAutomationHandler<TPayload>(
  type: AutomationJobType,
  handler: AutomationHandler<TPayload>
): void {
  if (handlers.has(type)) {
    throw new Error(`Automation handler already registered for ${type}`);
  }
  handlers.set(type, handler as AutomationHandler<unknown>);
}

export function getAutomationHandler(type: AutomationJobType): AutomationHandler<unknown> | undefined {
  return handlers.get(type);
}

export function clearAutomationHandlersForTests(): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Automation handlers may only be cleared in tests');
  }
  handlers.clear();
}
