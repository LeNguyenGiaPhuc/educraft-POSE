import type { NextFunction, Request, Response } from 'express';
import { UnauthorizedError } from '../../../shared/errors/app-error.js';
import { sendSuccess } from '../../../shared/http/response.js';
import {
  finalizeWrittenSubmissionSchema,
  writtenSubmissionParamSchema,
} from './written-grading.schemas.js';
import { writtenGradingService } from './written-grading.service.js';

export const writtenGradingController = {
  async getReview(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) throw new UnauthorizedError();
      const { submissionId } = writtenSubmissionParamSchema.parse(req.params);
      sendSuccess(res, await writtenGradingService.getReview(req.user.id, submissionId));
    } catch (error) { next(error); }
  },

  async retry(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) throw new UnauthorizedError();
      const { submissionId } = writtenSubmissionParamSchema.parse(req.params);
      sendSuccess(res, await writtenGradingService.retry(req.user.id, submissionId));
    } catch (error) { next(error); }
  },

  async finalize(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user) throw new UnauthorizedError();
      const { submissionId } = writtenSubmissionParamSchema.parse(req.params);
      const input = finalizeWrittenSubmissionSchema.parse(req.body);
      sendSuccess(res, await writtenGradingService.finalize(req.user.id, submissionId, input));
    } catch (error) { next(error); }
  },
};
