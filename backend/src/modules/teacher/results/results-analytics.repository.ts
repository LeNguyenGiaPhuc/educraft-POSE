import { notebookFeedback } from '../../notebook-feedback.js';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../../lib/prisma.js';
import type { PromptTopicsQuery, StatisticsQuery } from './results.schemas.js';
import { createActivityFilter, toNumber } from './results-query.helpers.js';
import { summarizeExerciseQuality, type ExerciseQualitySummary } from './results-quality.js';

function utcMonthPeriod(value: Date) {
  const year = value.getUTCFullYear();
  const month = value.getUTCMonth();
  return {
    key: `${year}-${String(month + 1).padStart(2, '0')}`,
    start: new Date(Date.UTC(year, month, 1)),
    end: new Date(Date.UTC(year, month + 1, 0)),
  };
}

function normalizePromptLabel(value: string) {
  return value.trim().replace(/\s+/g, ' ');
}

function isGreetingOnly(value: string) {
  const normalized = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return new Set(['hi', 'hello', 'chao', 'chao ban', 'xin chao', 'xin chao ban']).has(normalized);
}

export interface TeacherStatistics {
  studentCount: number;
  exercise: {
    activityCount: number;
    expectedSubmissions: number;
    submittedSubmissions: number;
    gradedSubmissions: number;
    pendingSubmissions: number;
    failedSubmissions: number;
    averageScore: number | null;
    submissionRate: number | null;
    quality: ExerciseQualitySummary;
  };
  notebook: {
    activityCount: number;
    periodCount: number;
    expectedSubmissions: number;
    submittedSubmissions: number;
    completedSubmissions: number;
    failedSubmissions: number;
    pendingSubmissions: number;
    submissionRate: number | null;
    completionRate: number | null;
    criteria: Array<{
      criterionId: string;
      content: string;
      needsSupplementation: number;
      undetermined: number;
    }>;
  };
}

export type StatisticsActivityScope = {
  id: string;
  kind: 'EXERCISE' | 'NOTEBOOK_CHECK';
  status: string;
  periodIds: string[];
};

export const resultsAnalyticsRepository = {
  async findStatistics(
    classroomId: string,
    classroomSubjectId: string,
    query: StatisticsQuery
  ): Promise<TeacherStatistics> {
    const exerciseActivityFilter = createActivityFilter(
      classroomSubjectId,
      query.activityId,
      'EXERCISE',
      true
    );
    const notebookActivityFilter = createActivityFilter(
      classroomSubjectId,
      query.activityId,
      'NOTEBOOK_CHECK',
      true
    );
    const notebookPeriodFilter: Prisma.NotebookCheckPeriodWhereInput = {
      activity: { activity: notebookActivityFilter },
    };
    if (query.periodId) {
      notebookPeriodFilter.id = query.periodId;
    }

    const studentCount = await prisma.classroomEnrollment.count({
      where: {
        classroom_id: classroomId,
        left_at: null,
        student: { role: 'STUDENT' },
      },
    });

    const exerciseActivities = await prisma.exerciseActivity.findMany({
      where: { activity: exerciseActivityFilter },
      select: {
        activity_id: true,
        exercise_type: true,
        activity: { select: { title: true, published_at: true } },
        questions: { select: { max_points: true } },
      },
    });
    const exerciseActivityCount = exerciseActivities.length;
    const notebookActivityCount = await prisma.notebookCheckActivity.count({
      where: { activity: notebookActivityFilter },
    });
    const notebookPeriodCount = await prisma.notebookCheckPeriod.count({
      where: notebookPeriodFilter,
    });

    const exerciseSubmissions = await prisma.exerciseSubmission.findMany({
      where: { activity: { activity: exerciseActivityFilter } },
      select: {
        activity_id: true,
        grading_status: true,
        total_score: true,
      },
    });

    const notebookSubmissions = await prisma.notebookSubmission.findMany({
      where: { period: notebookPeriodFilter },
      select: {
        processing_status: true,
        analysis_version: true,
        aiDraft: { select: { analysis_version: true, generated_at: true, suggestions: true } },
        period: { select: { activity: { select: { criteria: { select: { id: true, content: true } } } } } },
        assessment: {
          select: {
            results: {
              select: {
                status: true,
                criterion: {
                  select: {
                    id: true,
                    content: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    let gradedSubmissions = 0;
    let pendingSubmissions = 0;
    let failedSubmissions = 0;
    const gradedScores: number[] = [];

    for (const submission of exerciseSubmissions) {
      if (submission.grading_status === 'GRADED') {
        gradedSubmissions += 1;
        const score = toNumber(submission.total_score);
        if (score !== null) {
          gradedScores.push(score);
        }
      } else if (
        submission.grading_status === 'PENDING' ||
        submission.grading_status === 'PROCESSING'
      ) {
        pendingSubmissions += 1;
      } else if (submission.grading_status === 'FAILED') {
        failedSubmissions += 1;
      }
    }

    const criteria = new Map<
      string,
      { criterionId: string; content: string; needsSupplementation: number; undetermined: number }
    >();
    let completedNotebookSubmissions = 0;
    let pendingNotebookSubmissions = 0;
    let failedNotebookSubmissions = 0;

    for (const submission of notebookSubmissions) {
      const feedback = submission.assessment ?? notebookFeedback(submission, submission.period.activity.criteria);
      if (feedback) {
        completedNotebookSubmissions += 1;
      } else if (submission.processing_status === 'FAILED') {
        failedNotebookSubmissions += 1;
      } else {
        pendingNotebookSubmissions += 1;
      }

      for (const result of feedback?.results ?? []) {
        const current = criteria.get(result.criterion.id) ?? {
          criterionId: result.criterion.id,
          content: result.criterion.content,
          needsSupplementation: 0,
          undetermined: 0,
        };

        if (result.status === 'NEEDS_SUPPLEMENTATION') {
          current.needsSupplementation += 1;
        }
        if (result.status === 'UNDETERMINED') {
          current.undetermined += 1;
        }

        criteria.set(result.criterion.id, current);
      }
    }

    const expectedExerciseSubmissions = studentCount * exerciseActivityCount;
    const expectedNotebookSubmissions = studentCount * notebookPeriodCount;
    const quality = summarizeExerciseQuality(
      exerciseActivities.map((activity) => ({
        id: activity.activity_id,
        title: activity.activity.title,
        exerciseType: activity.exercise_type,
        publishedAt: activity.activity.published_at,
        maxPoints: activity.questions.reduce((sum, question) => sum + Number(question.max_points), 0),
      })),
      exerciseSubmissions.map((submission) => ({
        activityId: submission.activity_id,
        status: submission.grading_status,
        totalScore: toNumber(submission.total_score),
      })),
      studentCount,
    );

    return {
      studentCount,
      exercise: {
        activityCount: exerciseActivityCount,
        expectedSubmissions: expectedExerciseSubmissions,
        submittedSubmissions: exerciseSubmissions.length,
        gradedSubmissions,
        pendingSubmissions,
        failedSubmissions,
        averageScore:
          gradedScores.length > 0
            ? gradedScores.reduce((sum, score) => sum + score, 0) / gradedScores.length
            : null,
        submissionRate:
          expectedExerciseSubmissions > 0
            ? exerciseSubmissions.length / expectedExerciseSubmissions
            : null,
        quality,
      },
      notebook: {
        activityCount: notebookActivityCount,
        periodCount: notebookPeriodCount,
        expectedSubmissions: expectedNotebookSubmissions,
        submittedSubmissions: notebookSubmissions.length,
        completedSubmissions: completedNotebookSubmissions,
        pendingSubmissions: pendingNotebookSubmissions,
        failedSubmissions: failedNotebookSubmissions,
        submissionRate:
          expectedNotebookSubmissions > 0
            ? notebookSubmissions.length / expectedNotebookSubmissions
            : null,
        completionRate:
          notebookSubmissions.length > 0
            ? completedNotebookSubmissions / notebookSubmissions.length
            : null,
        criteria: Array.from(criteria.values()).sort((left, right) => {
          const leftCount = left.needsSupplementation + left.undetermined;
          const rightCount = right.needsSupplementation + right.undetermined;
          return rightCount - leftCount || left.content.localeCompare(right.content);
        }),
      },
    };
  },

  async findStatisticsActivityScope(
    classroomSubjectId: string,
    activityId: string
  ): Promise<StatisticsActivityScope | null> {
    const activity = await prisma.activity.findFirst({
      where: {
        id: activityId,
        classroom_subject_id: classroomSubjectId,
      },
      select: {
        id: true,
        kind: true,
        status: true,
        notebookCheck: {
          select: {
            periods: {
              select: { id: true },
            },
          },
        },
      },
    });

    if (!activity || (activity.status !== 'PUBLISHED' && activity.status !== 'CLOSED')) {
      return null;
    }

    return {
      id: activity.id,
      kind: activity.kind,
      status: activity.status,
      periodIds: activity.notebookCheck?.periods.map((period) => period.id) ?? [],
    };
  },

  async findStudentInClassroom(classroomId: string, studentId: string) {
    return prisma.classroomEnrollment.findFirst({
      where: {
        classroom_id: classroomId,
        student_id: studentId,
        student: { role: 'STUDENT' },
      },
      select: {
        student: {
          select: {
            id: true,
            username: true,
            full_name: true,
            status: true,
          },
        },
      },
    });
  },

  async findProgress(classroomSubjectId: string, studentId: string) {
    const scoreResults = await prisma.lessonScoreResult.findMany({
      where: {
        student_id: studentId,
        classroom_subject_id: classroomSubjectId,
        stream: 'ASSIGNED',
        lesson: { classroom_subject_id: classroomSubjectId },
      },
      orderBy: [{ occurred_at: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        lesson_id: true,
        exercise_submission_id: true,
        earned_points: true,
        max_points: true,
        occurred_at: true,
        graded_at: true,
        lesson: {
          select: {
            id: true,
            title: true,
          },
        },
      },
    });

    const lessonProgress = await prisma.studentLessonProgress.findMany({
      where: {
        student_id: studentId,
        stream: 'ASSIGNED',
        lesson: { classroom_subject_id: classroomSubjectId },
      },
      select: {
        lesson_id: true,
        has_difficulty: true,
        last_result_id: true,
        updated_at: true,
      },
    });

    return { scoreResults, lessonProgress };
  },

  async findPromptTopics(classroomSubjectId: string, query: PromptTopicsQuery) {
    const where: Prisma.SubjectPromptTopicWhereInput = {
      classroom_subject_id: classroomSubjectId,
    };

    if (query.studentId) {
      where.student_id = query.studentId;
    }

    if (query.periodStart && query.periodEnd) {
      where.period_start = { gte: new Date(`${query.periodStart}T00:00:00.000Z`) };
      where.period_end = { lte: new Date(`${query.periodEnd}T00:00:00.000Z`) };
    }

    const generatedTopics = await prisma.subjectPromptTopic.findMany({
      where,
      orderBy: [{ period_start: 'asc' }, { generated_at: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        student_id: true,
        period_start: true,
        period_end: true,
        topics: true,
        prompt_count: true,
        generated_at: true,
        student: {
          select: {
            id: true,
            username: true,
            full_name: true,
          },
        },
      },
    });

    const messageDateFilter = query.periodStart && query.periodEnd
      ? {
          gte: new Date(`${query.periodStart}T00:00:00.000Z`),
          lte: new Date(`${query.periodEnd}T23:59:59.999Z`),
        }
      : undefined;
    const chatQuestions = await prisma.aIMessage.findMany({
      where: {
        role: 'USER',
        attributed_classroom_subject_id: classroomSubjectId,
        ...(messageDateFilter ? { created_at: messageDateFilter } : {}),
        ...(query.studentId
          ? { turn: { conversation: { student_id: query.studentId } } }
          : {}),
      },
      orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        content: true,
        created_at: true,
        turn: {
          select: {
            conversation: {
              select: {
                student: {
                  select: { id: true, username: true, full_name: true },
                },
              },
            },
          },
        },
      },
    });

    const generatedPeriods = new Set(generatedTopics.map((item) => {
      const period = utcMonthPeriod(item.period_start);
      return `${item.student_id}:${period.key}`;
    }));
    const livePeriods = new Map<string, {
      id: string;
      student_id: string;
      period_start: Date;
      period_end: Date;
      topics: Array<{ label: string; count: number }>;
      prompt_count: number;
      generated_at: Date;
      student: { id: string; username: string; full_name: string };
    }>();

    for (const question of chatQuestions) {
      const label = normalizePromptLabel(question.content);
      if (!label || isGreetingOnly(label)) continue;
      const student = question.turn.conversation.student;
      const period = utcMonthPeriod(question.created_at);
      const key = `${student.id}:${period.key}`;
      if (generatedPeriods.has(key)) continue;

      const current = livePeriods.get(key) ?? {
        id: `live:${classroomSubjectId}:${key}`,
        student_id: student.id,
        period_start: period.start,
        period_end: period.end,
        topics: [],
        prompt_count: 0,
        generated_at: question.created_at,
        student,
      };
      const existingTopic = current.topics.find((topic) => topic.label === label);
      if (existingTopic) existingTopic.count += 1;
      else current.topics.push({ label, count: 1 });
      current.prompt_count += 1;
      if (question.created_at > current.generated_at) current.generated_at = question.created_at;
      livePeriods.set(key, current);
    }

    return [...generatedTopics, ...livePeriods.values()].sort((left, right) => {
      const periodOrder = left.period_start.getTime() - right.period_start.getTime();
      if (periodOrder) return periodOrder;
      const generatedOrder = left.generated_at.getTime() - right.generated_at.getTime();
      if (generatedOrder) return generatedOrder;
      return left.id.localeCompare(right.id);
    });
  },
};
