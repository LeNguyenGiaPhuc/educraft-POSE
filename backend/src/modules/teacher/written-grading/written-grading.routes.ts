import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate.js';
import { requireRole } from '../../../middleware/require-role.js';
import { writtenGradingController } from './written-grading.controller.js';

const router = Router();
router.use(authenticate, requireRole('TEACHER'));
router.get('/exercise-submissions/:submissionId/review', writtenGradingController.getReview);
router.post('/exercise-submissions/:submissionId/analysis/retry', writtenGradingController.retry);
router.post('/exercise-submissions/:submissionId/finalize', writtenGradingController.finalize);

export { router as teacherWrittenGradingRouter };
