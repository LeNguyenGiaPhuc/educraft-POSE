import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { findPublishedSourceSegments } from '../learning-sources/learning-source.repository.js';
import { prisma } from '../../lib/prisma.js';
import { AppError, BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../shared/errors/app-error.js';
import { aiDraftProvider } from '../teacher/activities/activity-ai-draft.provider.js';
import { enqueueJob } from '../automation/automation-job.repository.js';
import { recordLessonScoreAndRefreshProgress } from '../progress/lesson-progress.repository.js';
import { selfPracticeWrittenGradingRepository } from './self-practice-written-grading.repository.js';

const historyCursorSchema = z.object({ submittedAt: z.string().datetime(), id: z.string().uuid() });

export const practiceHistoryQuerySchema = z.object({
  scope: z.enum(['current', 'history']).default('current'),
  subjectId: z.string().uuid().optional(),
  exerciseType: z.enum(['QUIZ', 'WRITTEN']).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  before: z.string().trim().min(1).max(500).optional(),
}).transform((input, context) => {
  try {
    return { ...input, before: input.before ? historyCursorSchema.parse(JSON.parse(Buffer.from(input.before, 'base64url').toString('utf8'))) : undefined };
  } catch {
    context.addIssue({ code: 'custom', path: ['before'], message: 'Vị trí lịch sử tự ôn không hợp lệ' });
    return z.NEVER;
  }
});

type PracticeHistoryQuery = z.infer<typeof practiceHistoryQuerySchema>;

export const studentPracticeService = {
  async listPracticeSessions(studentId: string, input: PracticeHistoryQuery) {
    const memberships = await prisma.classroomEnrollment.findMany({
      where: { student_id: studentId },
      select: { classroom_id: true, left_at: true, classroom: { select: { status: true } } },
    });
    const current = memberships.find((item) => item.left_at === null && item.classroom.status === 'ACTIVE');
    const classIds = new Set<string>();
    for (const membership of memberships) {
      const isCurrent = membership.classroom_id === current?.classroom_id;
      if ((input.scope === 'current' && isCurrent) || (input.scope === 'history' && !isCurrent)) classIds.add(membership.classroom_id);
    }
    if (!classIds.size) return { items: [], nextCursor: null };
    const where: Prisma.SelfPracticeSessionWhereInput = {
      student_id: studentId, submitted_at: { not: null },
      classroomSubject: { classroom_id: { in: [...classIds] } },
    };
    if (input.subjectId) where.classroom_subject_id = input.subjectId;
    if (input.exerciseType) where.exercise_type = input.exerciseType;
    if (input.before) {
      const date = new Date(input.before.submittedAt);
      where.OR = [{ submitted_at: { lt: date } }, { submitted_at: date, id: { lt: input.before.id } }];
    }
    const rows = await prisma.selfPracticeSession.findMany({
      where, orderBy: [{ submitted_at: 'desc' }, { id: 'desc' }], take: input.limit + 1,
      select: {
        id: true, classroom_subject_id: true, exercise_type: true, difficulty: true, question_count: true,
        status: true, submitted_at: true, completed_at: true, total_score: true,
        classroomSubject: { select: { subject: { select: { name: true } }, classroom: { select: { id: true, name: true, academic_year: true } } } },
        lessons: { select: { lesson: { select: { id: true, title: true } } } },
        questions: { select: { max_points: true } },
      },
    });
    const page = rows.slice(0, input.limit);
    const last = page.at(-1);
    return {
      items: page.map((row) => ({
        id: row.id, classroomSubjectId: row.classroom_subject_id,
        subjectName: row.classroomSubject.subject.name, classroom: { id: row.classroomSubject.classroom.id, name: row.classroomSubject.classroom.name, academicYear: row.classroomSubject.classroom.academic_year },
        exerciseType: row.exercise_type, difficulty: row.difficulty, questionCount: row.question_count,
        status: row.status, submittedAt: row.submitted_at, completedAt: row.completed_at,
        totalScore: row.status === 'GRADED' && row.total_score !== null ? Number(row.total_score) : null,
        maxPoints: row.questions.reduce((sum, question) => sum + Number(question.max_points), 0),
        lessons: row.lessons.map((item) => item.lesson),
      })),
      nextCursor: rows.length > input.limit && last?.submitted_at
        ? Buffer.from(JSON.stringify({ submittedAt: last.submitted_at.toISOString(), id: last.id }), 'utf8').toString('base64url') : null,
    };
  },

  async createPracticeSession(studentId: string, input: { classroomSubjectId: string; lessonIds: string[]; exerciseType: 'QUIZ' | 'WRITTEN'; difficulty: 'BASIC' | 'INTERMEDIATE' | 'ADVANCED'; questionCount: number }) {
    const membership = await prisma.classroomEnrollment.findFirst({
      where: { student_id: studentId, left_at: null, classroom: { status: 'ACTIVE' } },
      select: { classroom_id: true },
    });
    if (!membership) throw new ForbiddenError('Chỉ học sinh có lớp hiện tại mới tạo được phiên tự ôn');
    const subject = await prisma.classroomSubject.findFirst({
      where: { id: input.classroomSubjectId, classroom_id: membership.classroom_id },
      select: { id: true },
    });
    if (!subject) throw new ForbiddenError('Môn học không thuộc lớp hiện tại');
    if (!input.lessonIds.length || new Set(input.lessonIds).size !== input.lessonIds.length) throw new BadRequestError('Chọn ít nhất một bài học khác nhau');

    const lessons = await prisma.lesson.findMany({
      where: {
        id: { in: input.lessonIds }, classroom_subject_id: subject.id, status: 'PUBLISHED',
        materials: { some: { status: 'PUBLISHED', versions: { some: { processing_status: 'PROCESSED', published_at: { not: null } } } } },
      },
      select: { id: true, title: true },
    });
    if (lessons.length !== input.lessonIds.length) throw new BadRequestError('Chỉ chọn bài đã công bố có học liệu xử lý thành công');
    const segments = await findPublishedSourceSegments({ classroomSubjectId: subject.id, lessonIds: input.lessonIds });
    const draft = await aiDraftProvider.generateDraft({
      exerciseType: input.exerciseType,
      difficulty: input.difficulty,
      questionCount: input.questionCount,
      lessonIds: input.lessonIds,
      teacherInstructions: '',
      segments: segments.map((segment) => ({ id: segment.id, content: segment.content, lessonId: segment.lessonId, materialTitle: segment.materialName })),
    });
    if (draft.status !== 'READY') throw new AppError(draft.message ?? 'Dịch vụ AI tạo câu hỏi chưa khả dụng', 503, 'AI_UNAVAILABLE');
    if (draft.questions.length !== input.questionCount) throw new AppError('Dịch vụ AI không trả về đủ câu hỏi hợp lệ', 502, 'AI_INVALID_RESPONSE');
    const allowedSegmentIds = new Set(segments.map((segment) => segment.id));
    if (draft.questions.some((question) => !input.lessonIds.includes(question.lessonId) || question.citations.some((citation) => !allowedSegmentIds.has(citation.segmentId)))) {
      throw new AppError('Dịch vụ AI trả về câu hỏi hoặc trích dẫn ngoài nguồn đã chọn', 502, 'AI_INVALID_RESPONSE');
    }

    return prisma.selfPracticeSession.create({
      data: {
        student_id: studentId,
        classroom_subject_id: subject.id,
        exercise_type: input.exerciseType,
        difficulty: input.difficulty,
        question_count: input.questionCount,
        status: 'PENDING',
        lessons: { create: input.lessonIds.map((lessonId) => ({ lesson_id: lessonId })) },
        questions: { create: draft.questions.map((question, index) => ({
          lesson_id: question.lessonId,
          prompt: question.prompt,
          options: question.options,
          max_points: question.maxPoints,
          answer_key: question.answerKey,
          marking_criteria: question.markingCriteria,
          explanation: question.explanation,
          sort_order: index + 1,
          citations: { create: question.citations.map((citation) => ({ segment_id: citation.segmentId, excerpt: citation.excerpt })) },
        })) },
      },
      include: { questions: { orderBy: { sort_order: 'asc' }, select: { id: true, prompt: true, options: true, max_points: true, lesson_id: true, lesson: { select: { id: true, title: true } }, citations: { include: { segment: { select: { id: true, position_label: true } } } } } } },
    });
  },

  async submitPracticeSession(studentId: string, sessionId: string, input: { answers: Array<{ questionId: string; answer: string }> }) {
    try {
      return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM self_practice_sessions WHERE id = ${sessionId}::uuid FOR UPDATE`;
      const session = await tx.selfPracticeSession.findFirst({
        where: { id: sessionId, student_id: studentId },
        include: { questions: { orderBy: { sort_order: 'asc' }, include: { citations: true } }, classroomSubject: { include: { classroom: true } } },
      });
      if (!session) throw new NotFoundError('Không tìm thấy phiên tự ôn');
      const enrollment = await tx.classroomEnrollment.findFirst({
        where: { student_id: studentId, classroom_id: session.classroomSubject.classroom_id, left_at: null, classroom: { status: 'ACTIVE' } },
        select: { id: true },
      });
      if (!enrollment) throw new ForbiddenError('Chỉ nộp phiên tự ôn trong lớp hiện tại');
      if (session.submitted_at) throw new ConflictError('Phiên tự ôn này đã được nộp');
      const questions = session.questions;
      const answerMap = new Map(input.answers.map((answer) => [answer.questionId, answer.answer.trim()]));
      if (answerMap.size !== questions.length || questions.some((question) => !answerMap.has(question.id))
        || input.answers.some((answer) => !questions.some((question) => question.id === answer.questionId))) {
        throw new BadRequestError('Cần trả lời đúng một lần cho tất cả câu hỏi trong phiên');
      }
      if ([...answerMap.values()].some((answer) => !answer)) throw new BadRequestError('Câu trả lời không được để trống');
      const isQuiz = session.exercise_type === 'QUIZ';
      const now = new Date();
      const answers = questions.map((question) => {
        const answer = answerMap.get(question.id);
        if (answer === undefined) throw new BadRequestError('Cần trả lời tất cả câu hỏi');
        return {
          question,
          answer,
          earned: isQuiz && answer === question.answer_key ? Number(question.max_points) : isQuiz ? 0 : null,
        };
      });
      const records = await Promise.all(answers.map(({ question, answer, earned }) => tx.studentAnswer.create({
        data: {
          question_id: question.id,
          self_practice_session_id: sessionId,
          answer,
          earned_points: earned,
          grading_status: isQuiz ? 'GRADED' : 'PENDING',
          explanation: isQuiz ? question.explanation : null,
          ...(isQuiz && question.citations.length ? { citations: { create: question.citations.map((citation) => ({ segment_id: citation.segment_id, excerpt: citation.excerpt })) } } : {}),
        },
      })));
      const total = isQuiz ? answers.reduce((sum, answer) => sum + (answer.earned ?? 0), 0) : null;
      const updated = await tx.selfPracticeSession.update({
        where: { id: sessionId },
        data: {
          submitted_at: now,
          completed_at: isQuiz ? now : null,
          status: isQuiz ? 'GRADED' : 'PENDING',
          total_score: total,
          grading_requested_at: isQuiz ? null : now,
          grading_started_at: null,
          grading_completed_at: isQuiz ? now : null,
          last_grading_error_code: null,
        },
      });
      if (!isQuiz) {
        await enqueueJob(tx, {
          type: 'SELF_PRACTICE_WRITTEN_GRADING',
          dedupeKey: `self-practice-written-grading:${sessionId}`,
          payload: { schemaVersion: 1, sessionId },
          priority: 25,
          maxAttempts: 3,
        });
      }
      if (isQuiz) {
        const perLesson = new Map<string, { earned: number; maximum: number }>();
        for (const { question, earned } of answers) {
          const score = perLesson.get(question.lesson_id) ?? { earned: 0, maximum: 0 };
          score.earned += earned ?? 0;
          score.maximum += Number(question.max_points);
          perLesson.set(question.lesson_id, score);
        }
        for (const [lessonId, score] of perLesson) {
          await recordLessonScoreAndRefreshProgress(tx, {
            studentId,
            classroomSubjectId: session.classroom_subject_id,
            lessonId,
            stream: 'SELF_PRACTICE',
            earnedPoints: score.earned,
            maxPoints: score.maximum,
            occurredAt: now,
            gradedAt: now,
            source: { selfPracticeSessionId: sessionId },
          });
        }
      }
      return { id: updated.id, status: updated.status, totalScore: updated.total_score, answers: records.length };
      });
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
        throw new ConflictError('Phiên tự ôn này đã được nộp; vui lòng tải lại kết quả');
      }
      throw error;
    }
  },

  async getPracticeSession(studentId: string, sessionId: string) {
    const session = await prisma.selfPracticeSession.findFirst({
      where: { id: sessionId, student_id: studentId, submitted_at: { not: null } },
      include: {
        classroomSubject: { include: {
          subject: { select: { name: true } },
          classroom: { select: { id: true, name: true, academic_year: true, status: true, enrollments: { where: { student_id: studentId, left_at: null }, select: { id: true } } } },
        } },
        questions: {
          orderBy: { sort_order: 'asc' },
          select: {
            id: true, prompt: true, options: true, answer_key: true, max_points: true, lesson_id: true,
            lesson: { select: { id: true, title: true } },
          },
        },
        answers: {
          orderBy: { answered_at: 'asc' },
          select: {
            id: true, question_id: true, answer: true, earned_points: true,
            explanation: true, grading_status: true,
            citations: { select: { segment_id: true, excerpt: true, segment: { select: { position_label: true } } } },
          },
        },
      },
    });
    if (!session?.submitted_at) throw new NotFoundError('Không tìm thấy phiên tự ôn đã nộp');
    const answersByQuestion = new Map(session.answers.map((answer) => [answer.question_id, answer]));
    return {
      id: session.id,
      classroomSubjectId: session.classroom_subject_id,
      subjectName: session.classroomSubject.subject.name,
      classroom: { id: session.classroomSubject.classroom.id, name: session.classroomSubject.classroom.name, academicYear: session.classroomSubject.classroom.academic_year },
      canRetry: session.exercise_type === 'WRITTEN' && session.status === 'FAILED' && session.classroomSubject.classroom.status === 'ACTIVE' && session.classroomSubject.classroom.enrollments.length > 0,
      maxPoints: session.questions.reduce((sum, question) => sum + Number(question.max_points), 0),
      status: session.status,
      exerciseType: session.exercise_type,
      difficulty: session.difficulty,
      questionCount: session.question_count,
      submittedAt: session.submitted_at,
      completedAt: session.completed_at,
      totalScore: session.total_score === null ? null : Number(session.total_score),
      questions: session.questions.map((question) => {
        const answer = answersByQuestion.get(question.id);
        return {
          id: question.id,
          prompt: question.prompt,
          options: question.options,
          correctAnswer: session.exercise_type === 'QUIZ' && session.status === 'GRADED' ? question.answer_key : null,
          lesson: question.lesson,
          maxPoints: Number(question.max_points),
          answer: answer?.answer ?? null,
          earnedPoints: answer?.earned_points === null || answer?.earned_points === undefined ? null : Number(answer.earned_points),
          feedback: answer?.explanation ?? null,
          gradingStatus: answer?.grading_status ?? 'PENDING',
          citations: answer?.citations.map((citation) => ({ segmentId: citation.segment_id, excerpt: citation.excerpt, position: citation.segment.position_label })) ?? [],
        };
      }),
    };
  },

  async retryPracticeSessionGrading(studentId: string, sessionId: string) {
    return selfPracticeWrittenGradingRepository.retryFailed(studentId, sessionId, new Date());
  },
};
