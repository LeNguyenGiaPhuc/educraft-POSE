import { notebookCheckRepository } from '../../teacher/notebook-checks/notebook-check.repository.js';
import { AutomationHandlerError, type AutomationHandler } from '../automation-handler.js';
import { deadlinePayloadSchema, type DeadlinePayload } from '../payloads/deadline.payload.js';

export const notebookPeriodAutoCloseHandler: AutomationHandler<DeadlinePayload> = {
  schema: deadlinePayloadSchema,
  async run(payload, context) {
    const expectedDeadline = new Date(payload.expectedDeadline);
    if (expectedDeadline.getTime() > context.now.getTime()) {
      throw new AutomationHandlerError('DEADLINE_NOT_REACHED', true);
    }
    await notebookCheckRepository.autoClosePeriod({
      periodId: payload.resourceId,
      expectedDeadline,
      deadlineVersion: payload.deadlineVersion,
      now: context.now,
    });
  },
};
