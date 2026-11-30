import { registerDeploymentReconciliationHandler } from './handlers/deployment-reconciliation.handler.js';
import { registerMaterialProcessingAutomation } from './handlers/material-processing.handler.js';
import { registerDeadlineCloseAutomation } from './handlers/deadline-close.automation.js';
import { deadlineReminderHandler } from './handlers/deadline-reminder.handler.js';
import { registerNotebookAnalysisAutomation } from './handlers/notebook-analysis.handler.js';
import { registerWrittenGradingAutomation } from './handlers/written-grading.handler.js';
import { registerStudentAiSummaryAutomation } from './handlers/student-ai-summary.handler.js';
import { registerSelfPracticeWrittenGradingAutomation } from './handlers/self-practice-written-grading.handler.js';
import { registerAutomationHandler } from './automation-registry.js';

let registered = false;

/**
 * Central bootstrap for domain handlers. Domain automation plans extend this
 * function so server startup always registers the complete handler set once.
 */
export function registerAutomationHandlers(): void {
  if (registered) return;
  registerDeploymentReconciliationHandler();
  registerMaterialProcessingAutomation();
  registerDeadlineCloseAutomation();
  registerAutomationHandler('DEADLINE_REMINDER', deadlineReminderHandler);
  registerNotebookAnalysisAutomation();
  registerWrittenGradingAutomation();
  registerStudentAiSummaryAutomation();
  registerSelfPracticeWrittenGradingAutomation();
  registered = true;
}

export function resetAutomationRegistrationForTests(): void {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Automation registration may only be reset in tests');
  }
  registered = false;
}
