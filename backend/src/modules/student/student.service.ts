import { notebookFeedback } from '../notebook-feedback.js';
import { prisma } from '../../lib/prisma.js';
import { env } from '../../config/env.js';
import { AppError, BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../shared/errors/app-error.js';
import { enqueueJob } from '../automation/automation-job.repository.js';
import { recordLessonScoreAndRefreshProgress } from '../progress/lesson-progress.repository.js';
import { defaultStorageProvider } from '../storage/storage-factory.js';
import { normalizeUploadFileName } from '../storage/file-validation.js';
import { studentTutorAiProvider } from './student-tutor-ai.provider.js';

const notebookFeedbackFields = {
  aiDraft: { select: { analysis_version: true, generated_at: true, suggestions: true } },
} as const;

const publishedMaterialsInclude = {
  where: { status: 'PUBLISHED' as const },
  orderBy: { created_at: 'asc' as const },
  include: {
    versions: {
      where: { processing_status: 'PROCESSED' as const, published_at: { not: null } },
      orderBy: { version_no: 'desc' as const }, take: 1,
      select: {
        id: true,
        version_no: true,
        file_name: true,
        processing_status: true,
        published_at: true,
        segments: {
          orderBy: { ordinal: 'asc' as const },
          select: { id: true, content: true, position_label: true },
        },
      },
    },
  },
};

const publishedLessonInclude = {
  where: { status: 'PUBLISHED' as const },
  orderBy: { published_at: 'desc' as const },
  include: { materials: publishedMaterialsInclude },
};

function requiredAnswer(answers: Map<string, string>, questionId: string) {
  const answer = answers.get(questionId);
  if (answer === undefined) throw new BadRequestError('Cần trả lời tất cả câu hỏi');
  return answer;
}

function shapeLesson(lesson: {
  id: string;
  title: string;
  published_at: Date | null;
  materials: Array<{
    id: string;
    file_name: string;
    versions: Array<{
      id: string;
      version_no: number;
      file_name?: string | null;
      processing_status: string;
      published_at: Date | null;
      segments: Array<{ id: string; content: string; position_label: string }>;
    }>;
  }>;
}) {
  return {
    id: lesson.id,
    title: lesson.title,
    publishedAt: lesson.published_at,
    materials: lesson.materials.map((material) => {
      const version = material.versions[0];
      return {
        id: material.id,
        name: normalizeUploadFileName(version?.file_name ?? material.file_name),
        versions: version?.processing_status === 'PROCESSED' && version.published_at ? [{
          id: version.id,
          number: version.version_no,
          processingStatus: version.processing_status,
          publishedAt: version.published_at,
          sources: version.segments.map((segment) => ({
            id: segment.id,
            content: segment.content,
            position: segment.position_label,
          })),
        }] : [],
      };
    }),
  };
}

async function getMemberships(studentId: string) {
  return prisma.classroomEnrollment.findMany({
    where: { student_id: studentId },
    orderBy: [{ joined_at: 'desc' }, { classroom: { academic_year: 'desc' } }],
    include: {
      classroom: {
        include: {
          classroomSubjects: {
            include: {
              subject: true,
              teacher: { select: { id: true, full_name: true } },
              lessons: publishedLessonInclude,
            },
          },
        },
      },
    },
  });
}

function shapeMembership(enrollment: Awaited<ReturnType<typeof getMemberships>>[number]) {
  const classroom = enrollment.classroom;
  return {
    enrollmentId: enrollment.id,
    joinedAt: enrollment.joined_at,
    leftAt: enrollment.left_at,
    classroom: {
      id: classroom.id,
      name: classroom.name,
      gradeLevel: classroom.grade_level,
      academicYear: classroom.academic_year,
      status: classroom.status,
    },
    subjects: classroom.classroomSubjects.map((classroomSubject) => ({
      id: classroomSubject.id,
      subjectId: classroomSubject.subject.id,
      name: classroomSubject.subject.name,
      teacher: classroomSubject.teacher ? {
        id: classroomSubject.teacher.id,
        name: classroomSubject.teacher.full_name,
      } : null,
      lessons: classroomSubject.lessons.map(shapeLesson),
    })),
  };
}

export const studentService = {
  async getWorkspace(studentId: string) {
    const [student, enrollments] = await Promise.all([
      prisma.user.findUnique({
        where: { id: studentId },
        select: { id: true, username: true, full_name: true },
      }),
      getMemberships(studentId),
    ]);
    if (!student) throw new NotFoundError('Không tìm thấy tài khoản học sinh');

    const current = enrollments.find((item) => item.left_at === null && item.classroom.status === 'ACTIVE') ?? null;
    const history = enrollments.filter((item) => item.id !== current?.id);
    return {
      student: { id: student.id, username: student.username, name: student.full_name },
      current: current ? shapeMembership(current) : null,
      history: history.map(shapeMembership),
    };
  },

  async getLesson(studentId: string, lessonId: string) {
    const memberships = await prisma.classroomEnrollment.findMany({
      where: { student_id: studentId },
      select: { classroom_id: true },
    });
    const lesson = await prisma.lesson.findFirst({
      where: {
        id: lessonId,
        status: 'PUBLISHED',
        classroomSubject: { classroom_id: { in: memberships.map((item) => item.classroom_id) } },
      },
      select: {
        id: true,
        classroom_subject_id: true,
        title: true,
        published_at: true,
        classroomSubject: { include: { classroom: true, subject: true } },
        materials: publishedMaterialsInclude,
      },
    });
    if (!lesson) throw new NotFoundError('Không tìm thấy bài học đã công bố');

    return {
      ...shapeLesson(lesson),
      subject: { id: lesson.classroom_subject_id, name: lesson.classroomSubject.subject.name },
      classroom: {
        id: lesson.classroomSubject.classroom.id,
        name: lesson.classroomSubject.classroom.name,
        academicYear: lesson.classroomSubject.classroom.academic_year,
        status: lesson.classroomSubject.classroom.status,
      },
    };
  },

  async downloadMaterial(studentId: string, lessonId: string, materialId: string) {
    const material = await prisma.learningMaterial.findFirst({
      where: {
        id: materialId,
        lesson_id: lessonId,
        status: 'PUBLISHED',
        lesson: {
          status: 'PUBLISHED',
          classroomSubject: { classroom: { enrollments: { some: { student_id: studentId } } } },
        },
      },
      select: {
        file_name: true,
        versions: {
          where: { processing_status: 'PROCESSED', published_at: { not: null } },
          orderBy: { version_no: 'desc' }, take: 1,
          select: { file_name: true, processing_status: true, published_at: true, storage_key: true, mime_type: true },
        },
      },
    });
    const version = material?.versions[0];
    if (!material || version?.processing_status !== 'PROCESSED' || !version.published_at) {
      throw new NotFoundError('Không tìm thấy tệp học liệu đã công bố');
    }
    const buffer = await defaultStorageProvider.open(version.storage_key);
    return { buffer, fileName: normalizeUploadFileName(version.file_name ?? material.file_name), mimeType: version.mime_type };
  },

  async summarizeLesson(studentId: string, lessonId: string) {
    const lesson = await this.getLesson(studentId, lessonId);
    if (lesson.classroom.status !== 'ACTIVE') throw new ForbiddenError('Lớp đã học chỉ được xem lại bài học');
    const enrollment = await prisma.classroomEnrollment.findFirst({
      where: { student_id: studentId, classroom_id: lesson.classroom.id, left_at: null },
      select: { id: true },
    });
    if (!enrollment) throw new ForbiddenError('Chỉ học sinh trong lớp hiện tại mới tạo được tóm tắt');

    const sources = lesson.materials.flatMap((material) => material.versions
      .filter((version) => version.processingStatus === 'PROCESSED' && version.publishedAt)
      .flatMap((version) => version.sources.filter((source) => source.content.trim()).map((source) => ({
        id: source.id,
        label: `${material.name} · ${source.position}`,
        content: source.content,
        materialName: material.name,
        position: source.position,
      }))));
    if (!sources.length) throw new BadRequestError('Bài học chưa có học liệu đã xử lý và công bố để tóm tắt');
    const sourceBytes = Buffer.byteLength(JSON.stringify(sources), 'utf8');
    if (sourceBytes > env.AI_MAX_TEXT_CONTEXT_BYTES) throw new BadRequestError('Học liệu quá dài để tóm tắt trong một lần');

    const result = await studentTutorAiProvider.answer({
      purpose: 'SUMMARY',
      subjectName: lesson.subject.name,
      question: `Hãy tóm tắt bài học "${lesson.title}" bằng tiếng Việt thành 3 đến 5 ý ngắn gọn, dễ hiểu cho học sinh. Chỉ dùng học liệu được cung cấp, nêu các ý chính và trích dẫn nguồn cho từng ý.`,
      history: [],
      sources: sources.map(({ id, label, content }) => ({ id, label, content })),
    });
    const sourceById = new Map(sources.map((source) => [source.id, source]));
    return {
      summary: result.answer,
      sources: result.citations.map((citation) => {
        const source = sourceById.get(citation.segmentId);
        if (!source) throw new AppError('Tóm tắt chứa nguồn không hợp lệ', 502, 'AI_PROVIDER_INVALID_RESPONSE');
        return { segmentId: source.id, materialName: source.materialName, position: source.position, excerpt: citation.excerpt };
      }),
    };
  },

  async listActivities(studentId: string) {
    const memberships = await prisma.classroomEnrollment.findMany({
      where: { student_id: studentId }, select: { classroom_id: true },
    });
    const classroomIds = memberships.map((item) => item.classroom_id);
    const activities = await prisma.activity.findMany({
      where: {
        classroomSubject: { classroom_id: { in: classroomIds } },
        status: { in: ['PUBLISHED', 'CLOSED'] },
        published_at: { not: null },
      },
      orderBy: [{ closes_at: 'asc' }, { published_at: 'desc' }],
      include: {
        classroomSubject: { include: { classroom: true, subject: true } },
        exercise: {
          include: {
            lessons: { include: { lesson: { select: { id: true, title: true } } } },
            questions: {
              orderBy: { sort_order: 'asc' },
              select: {
                id: true, prompt: true, options: true, max_points: true,
                explanation: true, lesson_id: true, sort_order: true,
                lesson: { select: { id: true, title: true } },
                citations: { include: { segment: { select: { id: true, position_label: true } } } },
              },
            },
            submissions: {
              where: { student_id: studentId },
              include: { answers: { include: { citations: true } }, scoreResults: true },
            },
          },
        },
        notebookCheck: {
          include: {
            criteria: { orderBy: { order_index: 'asc' } },
            periods: {
              orderBy: { period_no: 'desc' },
              include: {
                submissions: {
                  where: { student_id: studentId },
                  orderBy: { submitted_at: 'desc' },
                  include: {
                    files: { orderBy: { sort_order: 'asc' }, select: { id: true, mime_type: true, byte_size: true, sort_order: true } },
                    ...notebookFeedbackFields,
                    assessment: {
                      include: { evaluator: { select: { full_name: true } }, results: { include: { criterion: true } } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
    return activities.map((activity) => ({
      ...activity,
      notebookCheck: activity.notebookCheck ? {
        ...activity.notebookCheck,
        periods: activity.notebookCheck.periods.map((period) => ({
          ...period,
          submissions: period.submissions.map(({ aiDraft, ...submission }) => ({
            ...submission,
            assessment: submission.assessment ?? notebookFeedback(
              { ...submission, aiDraft }, activity.notebookCheck?.criteria ?? []
            ),
            files: submission.files.map((file) => ({ ...file, byte_size: Number(file.byte_size) })),
          })),
        })),
      } : null,
    }));
  },

  async submitExercise(studentId: string, activityId: string, input: { answers: Array<{ questionId: string; answer: string }> }) {
    try {
      return await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM activities WHERE id = ${activityId}::uuid FOR UPDATE`;
        const activity = await tx.activity.findFirst({
          where: { id: activityId, kind: 'EXERCISE' },
          include: {
            classroomSubject: { include: { classroom: true } },
            exercise: { include: { questions: { orderBy: { sort_order: 'asc' }, include: { citations: true } } } },
          },
        });
        if (!activity?.exercise) throw new NotFoundError('Không tìm thấy bài tập');

        const enrollment = await tx.classroomEnrollment.findFirst({
          where: {
            student_id: studentId,
            classroom_id: activity.classroomSubject.classroom_id,
            left_at: null,
            classroom: { status: 'ACTIVE' },
          },
          select: { id: true },
        });
        if (!enrollment) throw new ForbiddenError('Chỉ học sinh của lớp hiện tại mới được nộp bài');
        const now = new Date();
        if (activity.status !== 'PUBLISHED' || !activity.published_at || (activity.closes_at && activity.closes_at <= now)) {
          throw new ConflictError('Hoạt động đã đóng hoặc chưa được công bố');
        }
        const existing = await tx.exerciseSubmission.findUnique({
          where: { student_id_activity_id: { student_id: studentId, activity_id: activityId } },
          select: { id: true },
        });
        if (existing) throw new ConflictError('Bài này đã được nộp; mỗi hoạt động chỉ nhận một bài nộp');

        const questions = activity.exercise.questions;
        const answerMap = new Map(input.answers.map((answer) => [answer.questionId, answer.answer.trim()]));
        if (answerMap.size !== questions.length || questions.some((question) => !answerMap.has(question.id))
          || input.answers.some((answer) => !questions.some((question) => question.id === answer.questionId))) {
          throw new BadRequestError('Cần trả lời đúng một lần cho tất cả câu hỏi trong bài');
        }
        if ([...answerMap.values()].some((answer) => !answer)) throw new BadRequestError('Câu trả lời không được để trống');

        const isQuiz = activity.exercise.exercise_type === 'QUIZ';
        const gradedAnswers = questions.map((question) => {
          const answer = requiredAnswer(answerMap, question.id);
          return {
            question,
            answer,
            earned: isQuiz && answer === question.answer_key ? Number(question.max_points) : isQuiz ? 0 : null,
          };
        });
        const submission = await tx.exerciseSubmission.create({
          data: {
            student_id: studentId,
            activity_id: activityId,
            grading_status: isQuiz ? 'GRADED' : 'PENDING',
            grading_version: isQuiz ? 0 : 1,
            total_score: isQuiz ? gradedAnswers.reduce((total, answer) => total + (answer.earned ?? 0), 0) : null,
            graded_at: isQuiz ? now : null,
            ...(!isQuiz ? {
              aiDraft: { create: { grading_version: 1, requested_at: now } },
            } : {}),
            answers: {
              create: gradedAnswers.map(({ question, answer, earned }) => ({
                question_id: question.id,
                answer,
                earned_points: earned,
                grading_status: isQuiz ? 'GRADED' : 'PENDING',
                explanation: isQuiz ? question.explanation : null,
                ...(isQuiz && question.citations.length ? {
                  citations: { create: question.citations.map((citation) => ({ segment_id: citation.segment_id, excerpt: citation.excerpt })) },
                } : {}),
              })),
            },
          },
          include: { answers: true },
        });

        if (!isQuiz) {
          await enqueueJob(tx, {
            type: 'WRITTEN_GRADING',
            dedupeKey: `written-grading:${submission.id}:1`,
            payload: {
              schemaVersion: 1,
              submissionId: submission.id,
              gradingVersion: 1,
            },
            priority: 25,
            maxAttempts: 3,
          });
        }

        if (isQuiz) {
          const perLesson = new Map<string, { earned: number; maximum: number }>();
          for (const { question, earned } of gradedAnswers) {
            const scores = perLesson.get(question.lesson_id) ?? { earned: 0, maximum: 0 };
            scores.earned += earned ?? 0;
            scores.maximum += Number(question.max_points);
            perLesson.set(question.lesson_id, scores);
          }
          for (const [lessonId, score] of perLesson) {
            await recordLessonScoreAndRefreshProgress(tx, {
              studentId,
              classroomSubjectId: activity.classroom_subject_id,
              lessonId,
              stream: 'ASSIGNED',
              earnedPoints: score.earned,
              maxPoints: score.maximum,
              occurredAt: submission.submitted_at,
              gradedAt: now,
              source: { exerciseSubmissionId: submission.id },
            });
          }
        }

        return {
          id: submission.id,
          submittedAt: submission.submitted_at,
          gradingStatus: submission.grading_status,
          totalScore: submission.total_score,
          message: isQuiz ? 'Bài đã được lưu và chấm.' : 'Bài đã được lưu. Câu trả lời đang chờ chấm; chưa có điểm.',
        };
      });
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
        throw new ConflictError('Bài này đã được nộp; mỗi hoạt động chỉ nhận một bài nộp');
      }
      throw error;
    }
  },

  async listResults(studentId: string) {
    const [exerciseSubmissions, notebookSubmissions] = await Promise.all([
      prisma.exerciseSubmission.findMany({
        where: { student_id: studentId },
        orderBy: { submitted_at: 'desc' },
        include: {
          activity: {
            include: {
              activity: { include: { classroomSubject: { include: { classroom: true, subject: true } } } },
            },
          },
          answers: {
            include: {
              question: {
                select: {
                  id: true,
                  prompt: true,
                  max_points: true,
                  lesson: { select: { id: true, title: true } },
                  citations: {
                    include: {
                      segment: {
                        include: {
                          materialVersion: {
                            select: { file_name: true, version_no: true, material: { select: { file_name: true, lesson_id: true } } },
                          },
                        },
                      },
                    },
                  },
                },
              },
              citations: {
                include: {
                  segment: {
                    include: {
                      materialVersion: {
                        select: { file_name: true, version_no: true, material: { select: { file_name: true, lesson_id: true } } },
                      },
                    },
                  },
                },
              },
            },
          },
          scoreResults: { include: { lesson: true, classroomSubject: { include: { subject: true, classroom: true } } } },
        },
      }),
      prisma.notebookSubmission.findMany({
        where: { student_id: studentId },
        orderBy: { submitted_at: 'desc' },
        include: {
          period: {
            include: {
              activity: {
                include: {
                  activity: { include: { classroomSubject: { include: { classroom: true, subject: true } } } },
                  criteria: { orderBy: { order_index: 'asc' } },
                },
              },
            },
          },
          ...notebookFeedbackFields,
          assessment: { include: { evaluator: { select: { full_name: true } }, results: { include: { criterion: true } } } },
        },
      }),
    ]);
    const notebooks = notebookSubmissions.map(({ aiDraft, ...submission }) => ({
      ...submission,
      assessment: submission.assessment ?? notebookFeedback(
        { ...submission, aiDraft }, submission.period.activity.criteria
      ),
    }));
    return { exercises: exerciseSubmissions, notebooks };
  },

  async getProfile(studentId: string) {
    const [points, progress] = await Promise.all([
      prisma.lessonScoreResult.findMany({
        where: { student_id: studentId },
        orderBy: [{ occurred_at: 'asc' }, { id: 'asc' }],
        include: {
          lesson: { select: { id: true, title: true } },
          classroomSubject: { include: { classroom: true, subject: true } },
          exerciseSubmission: { select: { activity: { select: { exercise_type: true, activity: { select: { title: true } } } } } },
          practiceSession: { select: { exercise_type: true } },
        },
      }),
      prisma.studentLessonProgress.findMany({
        where: { student_id: studentId },
        include: { lesson: { select: { id: true, title: true, classroom_subject_id: true } } },
      }),
    ]);
    return { points, progress };
  },

  async ensureLessonAccess(studentId: string, lessonId: string) {
    const lesson = await prisma.lesson.findFirst({
      where: { id: lessonId, status: 'PUBLISHED', classroomSubject: { classroom: { enrollments: { some: { student_id: studentId } } } } },
      select: { id: true },
    });
    if (!lesson) throw new ForbiddenError('Bài học không thuộc lớp của học sinh này');
  },
};
