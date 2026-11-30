import type { GradingStatus, Prisma, SubmissionStatus } from '@prisma/client';
import { prisma } from '../../../lib/prisma.js';
import { BadRequestError } from '../../../shared/errors/app-error.js';
import type { PromptTopicsQuery, StatisticsQuery, SubmissionQuery } from './results.schemas.js';

const exerciseStatuses = new Set(['PENDING', 'PROCESSING', 'GRADED', 'FAILED']);
const notebookStatuses = new Set(['CURRENT', 'LOCKED', 'FINALIZED']);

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

export interface SubmissionSummary {
  id: string;
  submissionId: string | null;
  kind: 'EXERCISE' | 'NOTEBOOK_CHECK';
  activityId: string;
  activityTitle: string;
  student: {
    id: string;
    username: string;
    fullName: string;
  };
  submittedAt: string | null;
  status: string;
  score: number | null;
  gradedAt: string | null;
  isCurrentMember: boolean;
}

export interface SubmissionListResult {
  items: SubmissionSummary[];
  total: number;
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
  };
  notebook: {
    activityCount: number;
    periodCount: number;
    expectedSubmissions: number;
    submittedSubmissions: number;
    finalizedSubmissions: number;
    pendingSubmissions: number;
    submissionRate: number | null;
    finalizationRate: number | null;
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

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }

  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function toIso(value: Date | string | null): string | null {
  if (!value) {
    return null;
  }

  return value instanceof Date ? value.toISOString() : value;
}

function createActivityFilter(
  classroomSubjectId: string,
  activityId: string | undefined,
  kind: 'EXERCISE' | 'NOTEBOOK_CHECK',
  includeOnlyPublishedActivities = false
): Prisma.ActivityWhereInput {
  const filter: Prisma.ActivityWhereInput = {
    classroom_subject_id: classroomSubjectId,
    kind,
  };

  if (activityId) {
    filter.id = activityId;
  }

  if (includeOnlyPublishedActivities) {
    filter.status = { in: ['PUBLISHED', 'CLOSED'] };
  }

  return filter;
}

function createExerciseSubmissionWhere(
  classroomSubjectId: string,
  query: SubmissionQuery
): Prisma.ExerciseSubmissionWhereInput | null {
  if (query.status && !exerciseStatuses.has(query.status)) {
    return null;
  }

  const where: Prisma.ExerciseSubmissionWhereInput = {
    activity: {
      activity: createActivityFilter(classroomSubjectId, query.activityId, 'EXERCISE'),
    },
  };

  if (query.studentId) {
    where.student_id = query.studentId;
  }

  if (query.status) {
    where.grading_status = query.status as GradingStatus;
  }

  return where;
}

function createNotebookSubmissionWhere(
  classroomSubjectId: string,
  query: SubmissionQuery
): Prisma.NotebookSubmissionWhereInput | null {
  if (query.status && !notebookStatuses.has(query.status)) {
    return null;
  }

  const where: Prisma.NotebookSubmissionWhereInput = {
    period: {
      activity: {
        activity: createActivityFilter(classroomSubjectId, query.activityId, 'NOTEBOOK_CHECK'),
      },
    },
  };

  if (query.studentId) {
    where.student_id = query.studentId;
  }

  if (query.status) {
    where.status = query.status as SubmissionStatus;
  }

  return where;
}

function compareSubmittedAt(left: SubmissionSummary, right: SubmissionSummary): number {
  if (!left.submittedAt && !right.submittedAt) {
    return left.id.localeCompare(right.id);
  }
  if (!left.submittedAt) return 1;
  if (!right.submittedAt) return -1;

  const timeDifference =
    new Date(left.submittedAt).getTime() - new Date(right.submittedAt).getTime();

  if (timeDifference !== 0) {
    return timeDifference;
  }

  return left.id.localeCompare(right.id);
}

function isRosterEligible(joinedAt: Date, closesAt: Date | null): boolean {
  return !closesAt || joinedAt.getTime() <= closesAt.getTime();
}

function createMissingId(kind: SubmissionSummary['kind'], sourceId: string, studentId: string): string {
  return `missing:${kind.toLowerCase()}:${sourceId}:${studentId}`;
}

export const resultsRepository = {
  async findSubmissions(
    classroomSubjectId: string,
    query: SubmissionQuery
  ): Promise<SubmissionListResult> {
    const classroomSubject = await prisma.classroomSubject.findUnique({
      where: { id: classroomSubjectId },
      select: { classroom_id: true },
    });
    const currentEnrollments = classroomSubject
      ? await prisma.classroomEnrollment.findMany({
          where: {
            classroom_id: classroomSubject.classroom_id,
            left_at: null,
            student: { role: 'STUDENT' },
          },
          select: { student_id: true },
        })
      : [];
    const currentStudentIds = new Set(currentEnrollments.map((enrollment) => enrollment.student_id));

    const skip = (query.page - 1) * query.pageSize;
    const take = skip + query.pageSize;
    const shouldReadExercises = !query.kind || query.kind === 'EXERCISE';
    const shouldReadNotebooks = !query.kind || query.kind === 'NOTEBOOK_CHECK';

    const exerciseWhere = shouldReadExercises
      ? createExerciseSubmissionWhere(classroomSubjectId, query)
      : null;
    const notebookWhere = shouldReadNotebooks
      ? createNotebookSubmissionWhere(classroomSubjectId, query)
      : null;

    const exerciseRows = exerciseWhere
      ? await prisma.exerciseSubmission.findMany({
          where: exerciseWhere,
          orderBy: [{ submitted_at: 'asc' }, { id: 'asc' }],
          take,
          select: {
            id: true,
            submitted_at: true,
            grading_status: true,
            total_score: true,
            graded_at: true,
            student: {
              select: {
                id: true,
                username: true,
                full_name: true,
              },
            },
            activity: {
              select: {
                activity: {
                  select: {
                    id: true,
                    title: true,
                  },
                },
              },
            },
          },
        })
      : [];

    const notebookRows = notebookWhere
      ? await prisma.notebookSubmission.findMany({
          where: notebookWhere,
          orderBy: [{ submitted_at: 'asc' }, { id: 'asc' }],
          take,
          select: {
            id: true,
            submitted_at: true,
            status: true,
            assessment: {
              select: {
                reviewed_at: true,
              },
            },
            student: {
              select: {
                id: true,
                username: true,
                full_name: true,
              },
            },
            period: {
              select: {
                activity: {
                  select: {
                    activity: {
                      select: {
                        id: true,
                        title: true,
                      },
                    },
                  },
                },
              },
            },
          },
        })
      : [];

    const items: SubmissionSummary[] = [];

    for (const row of exerciseRows) {
      items.push({
        id: row.id,
        submissionId: row.id,
        kind: 'EXERCISE',
        activityId: row.activity.activity.id,
        activityTitle: row.activity.activity.title,
        student: {
          id: row.student.id,
          username: row.student.username,
          fullName: row.student.full_name,
        },
        submittedAt: row.submitted_at.toISOString(),
        status: row.grading_status,
        score: toNumber(row.total_score),
        gradedAt: toIso(row.graded_at),
        isCurrentMember: currentStudentIds.has(row.student.id),
      });
    }

    for (const row of notebookRows) {
      items.push({
        id: row.id,
        submissionId: row.id,
        kind: 'NOTEBOOK_CHECK',
        activityId: row.period.activity.activity.id,
        activityTitle: row.period.activity.activity.title,
        student: {
          id: row.student.id,
          username: row.student.username,
          fullName: row.student.full_name,
        },
        submittedAt: row.submitted_at.toISOString(),
        status: row.status,
        score: null,
        gradedAt: toIso(row.assessment?.reviewed_at ?? null),
        isCurrentMember: currentStudentIds.has(row.student.id),
      });
    }

    items.sort(compareSubmittedAt);

    const exerciseTotal = exerciseWhere
      ? await prisma.exerciseSubmission.count({ where: exerciseWhere })
      : 0;
    const notebookTotal = notebookWhere
      ? await prisma.notebookSubmission.count({ where: notebookWhere })
      : 0;

    return {
      items: items.slice(skip, skip + query.pageSize),
      total: exerciseTotal + notebookTotal,
    };
  },

  async findSubmissionRoster(
    classroomSubjectId: string,
    query: SubmissionQuery
  ): Promise<SubmissionListResult> {
    if (!query.activityId) {
      return { items: [], total: 0 };
    }

    const activity = await prisma.activity.findFirst({
      where: {
        id: query.activityId,
        classroom_subject_id: classroomSubjectId,
      },
      select: {
        id: true,
        kind: true,
        title: true,
        status: true,
        published_at: true,
        closes_at: true,
        updated_at: true,
        classroomSubject: { select: { classroom_id: true } },
      },
    });

    if (!activity) {
      return { items: [], total: 0 };
    }

    if (query.kind && query.kind !== activity.kind) {
      return { items: [], total: 0 };
    }

    const currentEnrollments = await prisma.classroomEnrollment.findMany({
      where: {
        classroom_id: activity.classroomSubject.classroom_id,
        left_at: null,
        student: {
          role: 'STUDENT',
          ...(query.studentId ? { id: query.studentId } : {}),
        },
      },
      orderBy: [{ joined_at: 'desc' }, { id: 'asc' }],
      select: {
        student_id: true,
        joined_at: true,
        student: {
          select: {
            id: true,
            username: true,
            full_name: true,
          },
        },
      },
    });

    const currentStudents = new Map<string, (typeof currentEnrollments)[number]>();
    for (const enrollment of currentEnrollments) {
      if (!currentStudents.has(enrollment.student_id)) {
        currentStudents.set(enrollment.student_id, enrollment);
      }
    }

    const items: SubmissionSummary[] = [];

    if (activity.kind === 'EXERCISE') {
      const submissions = await prisma.exerciseSubmission.findMany({
        where: {
          activity_id: activity.id,
          ...(query.studentId ? { student_id: query.studentId } : {}),
        },
        orderBy: [{ submitted_at: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          submitted_at: true,
          grading_status: true,
          total_score: true,
          graded_at: true,
          student: {
            select: {
              id: true,
              username: true,
              full_name: true,
            },
          },
        },
      });

      const submissionsByStudent = new Map<string, (typeof submissions)[number]>();
      for (const submission of submissions) {
        submissionsByStudent.set(submission.student.id, submission);
        const isCurrentMember = currentStudents.has(submission.student.id);
        if (!query.status || query.status === submission.grading_status) {
          items.push({
            id: submission.id,
            submissionId: submission.id,
            kind: 'EXERCISE',
            activityId: activity.id,
            activityTitle: activity.title,
            student: {
              id: submission.student.id,
              username: submission.student.username,
              fullName: submission.student.full_name,
            },
            submittedAt: submission.submitted_at.toISOString(),
            status: submission.grading_status,
            score: toNumber(submission.total_score),
            gradedAt: toIso(submission.graded_at),
            isCurrentMember,
          });
        }
      }

      const missingClosesAt = activity.closes_at ?? (activity.status === 'CLOSED' ? activity.updated_at : null);
      const canCreateMissing = activity.status !== 'DRAFT' && Boolean(activity.published_at);
      if (canCreateMissing && (!query.status || query.status === 'MISSING')) {
        for (const [studentId, enrollment] of currentStudents) {
          if (submissionsByStudent.has(studentId) || !isRosterEligible(enrollment.joined_at, missingClosesAt)) {
            continue;
          }

          items.push({
            id: createMissingId('EXERCISE', activity.id, studentId),
            submissionId: null,
            kind: 'EXERCISE',
            activityId: activity.id,
            activityTitle: activity.title,
            student: {
              id: enrollment.student.id,
              username: enrollment.student.username,
              fullName: enrollment.student.full_name,
            },
            submittedAt: null,
            status: 'MISSING',
            score: null,
            gradedAt: null,
            isCurrentMember: true,
          });
        }
      }
    } else {
      if (!query.periodId) {
        throw new BadRequestError('Cần chọn đợt kiểm tra vở để xem sĩ số nộp bài');
      }

      const period = await prisma.notebookCheckPeriod.findFirst({
        where: {
          id: query.periodId,
          activity_id: activity.id,
        },
        select: {
          id: true,
          due_at: true,
          closed_at: true,
        },
      });

      if (!period) {
        return { items: [], total: 0 };
      }

      const submissions = await prisma.notebookSubmission.findMany({
        where: {
          period_id: period.id,
          ...(query.studentId ? { student_id: query.studentId } : {}),
        },
        orderBy: [{ submitted_at: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          submitted_at: true,
          status: true,
          assessment: { select: { reviewed_at: true } },
          student: {
            select: {
              id: true,
              username: true,
              full_name: true,
            },
          },
        },
      });

      const submissionsByStudent = new Map<string, (typeof submissions)[number]>();
      for (const submission of submissions) {
        submissionsByStudent.set(submission.student.id, submission);
        const isCurrentMember = currentStudents.has(submission.student.id);
        if (!query.status || query.status === submission.status) {
          items.push({
            id: submission.id,
            submissionId: submission.id,
            kind: 'NOTEBOOK_CHECK',
            activityId: activity.id,
            activityTitle: activity.title,
            student: {
              id: submission.student.id,
              username: submission.student.username,
              fullName: submission.student.full_name,
            },
            submittedAt: submission.submitted_at.toISOString(),
            status: submission.status,
            score: null,
            gradedAt: toIso(submission.assessment?.reviewed_at ?? null),
            isCurrentMember,
          });
        }
      }

      if (!query.status || query.status === 'MISSING') {
        for (const [studentId, enrollment] of currentStudents) {
          if (
            submissionsByStudent.has(studentId) ||
            !isRosterEligible(enrollment.joined_at, period.closed_at ?? period.due_at)
          ) {
            continue;
          }

          items.push({
            id: createMissingId('NOTEBOOK_CHECK', period.id, studentId),
            submissionId: null,
            kind: 'NOTEBOOK_CHECK',
            activityId: activity.id,
            activityTitle: activity.title,
            student: {
              id: enrollment.student.id,
              username: enrollment.student.username,
              fullName: enrollment.student.full_name,
            },
            submittedAt: null,
            status: 'MISSING',
            score: null,
            gradedAt: null,
            isCurrentMember: true,
          });
        }
      }
    }

    items.sort(compareSubmittedAt);
    const skip = (query.page - 1) * query.pageSize;
    return {
      items: items.slice(skip, skip + query.pageSize),
      total: items.length,
    };
  },

  async findExerciseSubmissionResult(submissionId: string) {
    return prisma.exerciseSubmission.findUnique({
      where: { id: submissionId },
      select: {
        id: true,
        activity_id: true,
        submitted_at: true,
        grading_status: true,
        total_score: true,
        graded_at: true,
        student: {
          select: {
            id: true,
            username: true,
            full_name: true,
          },
        },
        activity: {
          select: {
            exercise_type: true,
            activity: {
              select: {
                id: true,
                title: true,
                description: true,
                status: true,
                closes_at: true,
                classroom_subject_id: true,
                classroomSubject: {
                  select: {
                    id: true,
                    classroom_id: true,
                    subject: { select: { id: true, name: true } },
                    classroom: {
                      select: {
                        id: true,
                        name: true,
                        academic_year: true,
                        grade_level: true,
                        status: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
        answers: {
          select: {
            id: true,
            question_id: true,
            answer: true,
            earned_points: true,
            explanation: true,
            grading_status: true,
            answered_at: true,
            question: {
              select: {
                id: true,
                prompt: true,
                max_points: true,
                sort_order: true,
                explanation: true,
              },
            },
            citations: {
              select: {
                excerpt: true,
                segment: {
                  select: {
                    id: true,
                    position_type: true,
                    position_index: true,
                    position_label: true,
                    content: true,
                  },
                },
              },
            },
          },
        },
      },
    });
  },

  async findNotebookSubmissionResult(submissionId: string) {
    return prisma.notebookSubmission.findUnique({
      where: { id: submissionId },
      select: {
        id: true,
        submitted_at: true,
        updated_at: true,
        status: true,
        processing_status: true,
        student: {
          select: {
            id: true,
            username: true,
            full_name: true,
          },
        },
        period: {
          select: {
            id: true,
            period_no: true,
            due_at: true,
            closed_at: true,
            activity: {
              select: {
                activity: {
                  select: {
                    id: true,
                    title: true,
                    description: true,
                    status: true,
                    classroom_subject_id: true,
                    classroomSubject: {
                      select: {
                        id: true,
                        classroom_id: true,
                        subject: { select: { id: true, name: true } },
                        classroom: {
                          select: {
                            id: true,
                            name: true,
                            academic_year: true,
                            grade_level: true,
                            status: true,
                          },
                        },
                      },
                    },
                  },
                },
                criteria: {
                  orderBy: { order_index: 'asc' },
                  select: {
                    id: true,
                    content: true,
                    order_index: true,
                  },
                },
              },
            },
          },
        },
        assessment: {
          select: {
            id: true,
            teacher_comment: true,
            reviewed_at: true,
            evaluator: {
              select: {
                id: true,
                username: true,
                full_name: true,
              },
            },
            results: {
              orderBy: { criterion: { order_index: 'asc' } },
              select: {
                id: true,
                criterion_id: true,
                status: true,
                note: true,
                criterion: {
                  select: {
                    id: true,
                    content: true,
                    order_index: true,
                  },
                },
              },
            },
          },
        },
      },
    });
  },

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

    const exerciseActivityCount = await prisma.exerciseActivity.count({
      where: { activity: exerciseActivityFilter },
    });
    const notebookActivityCount = await prisma.notebookCheckActivity.count({
      where: { activity: notebookActivityFilter },
    });
    const notebookPeriodCount = await prisma.notebookCheckPeriod.count({
      where: notebookPeriodFilter,
    });

    const exerciseSubmissions = await prisma.exerciseSubmission.findMany({
      where: { activity: { activity: exerciseActivityFilter } },
      select: {
        grading_status: true,
        total_score: true,
      },
    });

    const notebookSubmissions = await prisma.notebookSubmission.findMany({
      where: { period: notebookPeriodFilter },
      select: {
        status: true,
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
    let finalizedNotebookSubmissions = 0;
    let pendingNotebookSubmissions = 0;

    for (const submission of notebookSubmissions) {
      if (submission.status === 'FINALIZED') {
        finalizedNotebookSubmissions += 1;
      } else {
        pendingNotebookSubmissions += 1;
      }

      for (const result of submission.assessment?.results ?? []) {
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
      },
      notebook: {
        activityCount: notebookActivityCount,
        periodCount: notebookPeriodCount,
        expectedSubmissions: expectedNotebookSubmissions,
        submittedSubmissions: notebookSubmissions.length,
        finalizedSubmissions: finalizedNotebookSubmissions,
        pendingSubmissions: pendingNotebookSubmissions,
        submissionRate:
          expectedNotebookSubmissions > 0
            ? notebookSubmissions.length / expectedNotebookSubmissions
            : null,
        finalizationRate:
          notebookSubmissions.length > 0
            ? finalizedNotebookSubmissions / notebookSubmissions.length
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
