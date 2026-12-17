import type { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { BadRequestError, UnauthorizedError } from '../../shared/errors/app-error.js';
import { sendSuccess } from '../../shared/http/response.js';
import { validateMaterialFile } from '../storage/file-validation.js';
import { studentService } from './student.service.js';
import { studentCalendarService } from './student-calendar.service.js';
import { studentPracticeService, practiceHistoryQuerySchema } from './student-practice.service.js';
import { studentNotebookService } from './student-notebook.service.js';
import { studentChatService } from './student-chat.service.js';
import { studentSourceService } from './student-source.service.js';
import { studentChatQuerySchema, studentChatTurnSchema } from './student-chat.schemas.js';

function studentId(req: Request) {
  if (req.user?.role !== 'STUDENT') throw new UnauthorizedError();
  return req.user.id;
}

async function handle<T>(res: Response, next: NextFunction, action: () => Promise<T>) {
  try { sendSuccess(res, await action()); } catch (error) { next(error); }
}

export const studentController = {
  source: (req: Request, res: Response, next: NextFunction) => handle(res, next, () => studentSourceService.readSource(studentId(req), z.string().uuid().parse(req.params.segmentId))),
  downloadSource: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const file = await studentSourceService.downloadSource(studentId(req), z.string().uuid().parse(req.params.segmentId));
      res.setHeader('Content-Type', file.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(file.buffer);
    } catch (error) { next(error); }
  },
  chat: (req: Request, res: Response, next: NextFunction) => handle(res, next, () => {
    const input = studentChatQuerySchema.parse(req.query);
    return studentChatService.getTimeline(studentId(req), input);
  }),
  sendGlobalChatTurn: (req: Request, res: Response, next: NextFunction) => handle(
    res,
    next,
    () => studentChatService.sendTurn(studentId(req), studentChatTurnSchema.parse(req.body))
  ),
  workspace: (req: Request, res: Response, next: NextFunction) => handle(res, next, () => studentService.getWorkspace(studentId(req))),
  activities: (req: Request, res: Response, next: NextFunction) => handle(res, next, () => studentService.listActivities(studentId(req))),
  results: (req: Request, res: Response, next: NextFunction) => handle(res, next, () => studentService.listResults(studentId(req))),
  profile: (req: Request, res: Response, next: NextFunction) => handle(res, next, () => studentService.getProfile(studentId(req))),
  calendar: (req: Request, res: Response, next: NextFunction) => handle(res, next, () => studentCalendarService.getCalendar(studentId(req))),
  notifications: (req: Request, res: Response, next: NextFunction) => handle(res, next, () => {
    const input = z.object({ before: z.string().trim().min(1).max(500).optional() }).parse(req.query);
    return studentCalendarService.listNotifications(studentId(req), { limit: 20, before: input.before });
  }),
  lesson: (req: Request, res: Response, next: NextFunction) => handle(res, next, () => studentService.getLesson(studentId(req), z.string().uuid().parse(req.params.lessonId))),
  downloadMaterial: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const file = await studentService.downloadMaterial(
        studentId(req), z.string().uuid().parse(req.params.lessonId), z.string().uuid().parse(req.params.materialId)
      );
      res.setHeader('Content-Type', file.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(file.buffer);
    } catch (error) { next(error); }
  },
  summarizeLesson: (req: Request, res: Response, next: NextFunction) => handle(res, next, () => studentService.summarizeLesson(studentId(req), z.string().uuid().parse(req.params.lessonId))),
  markNotification: (req: Request, res: Response, next: NextFunction) => handle(res, next, async () => {
    const input = z.object({ read: z.boolean() }).parse(req.body);
    return studentCalendarService.markNotificationRead(studentId(req), z.string().uuid().parse(req.params.notificationId), input.read);
  }),
  submitExercise: (req: Request, res: Response, next: NextFunction) => handle(res, next, async () => {
    const input = z.object({
      answers: z.array(z.object({ questionId: z.string().uuid(), answer: z.string().max(10_000) })).min(1).max(20),
    }).parse(req.body);
    return studentService.submitExercise(studentId(req), z.string().uuid().parse(req.params.activityId), input);
  }),
  saveNotebookImages: (req: Request, res: Response, next: NextFunction) => handle(res, next, async () => {
    const files = Array.isArray(req.files) ? req.files : [];
    const validFiles = files.map((file) => {
      const candidate = { originalname: file.originalname, mimetype: file.mimetype, size: file.size, buffer: file.buffer };
      const validation = validateMaterialFile(candidate);
      if (!validation.isValid || !['image/jpeg', 'image/png'].includes(file.mimetype)) throw new BadRequestError(validation.error ?? 'Chỉ chấp nhận ảnh JPEG hoặc PNG hợp lệ');
      return candidate;
    });
    const mode = z.enum(['append', 'replace']).parse(req.body.mode ?? 'replace');
    return studentNotebookService.saveNotebookImages(studentId(req), z.string().uuid().parse(req.params.activityId), validFiles, mode);
  }),
  deleteNotebookSubmission: (req: Request, res: Response, next: NextFunction) => handle(res, next, () => studentNotebookService.deleteNotebookSubmission(studentId(req), z.string().uuid().parse(req.params.submissionId))),
  notebookFile: async (req: Request, res: Response, next: NextFunction) => {
    try {
      const file = await studentNotebookService.getNotebookFile(studentId(req), z.string().uuid().parse(req.params.submissionId), z.string().uuid().parse(req.params.fileId));
      res.setHeader('Content-Type', file.mimeType);
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(file.buffer);
    } catch (error) { next(error); }
  },
  listPracticeSessions: (req: Request, res: Response, next: NextFunction) => handle(res, next, () => studentPracticeService.listPracticeSessions(studentId(req), practiceHistoryQuerySchema.parse(req.query))),
  createPracticeSession: (req: Request, res: Response, next: NextFunction) => handle(res, next, async () => {
    const input = z.object({
      classroomSubjectId: z.string().uuid(),
      lessonIds: z.array(z.string().uuid()).min(1).max(20),
      exerciseType: z.enum(['QUIZ', 'WRITTEN']),
      difficulty: z.enum(['BASIC', 'INTERMEDIATE', 'ADVANCED']),
      questionCount: z.number().int().min(1).max(20),
    }).parse(req.body);
    return studentPracticeService.createPracticeSession(studentId(req), input);
  }),
  submitPracticeSession: (req: Request, res: Response, next: NextFunction) => handle(res, next, async () => {
    const input = z.object({
      answers: z.array(z.object({ questionId: z.string().uuid(), answer: z.string().max(10_000) })).min(1).max(20),
    }).parse(req.body);
    return studentPracticeService.submitPracticeSession(studentId(req), z.string().uuid().parse(req.params.sessionId), input);
  }),
  getPracticeSession: (req: Request, res: Response, next: NextFunction) => handle(
    res, next,
    () => studentPracticeService.getPracticeSession(studentId(req), z.string().uuid().parse(req.params.sessionId))
  ),
  retryPracticeSessionGrading: (req: Request, res: Response, next: NextFunction) => handle(
    res, next,
    () => studentPracticeService.retryPracticeSessionGrading(studentId(req), z.string().uuid().parse(req.params.sessionId))
  ),
};
