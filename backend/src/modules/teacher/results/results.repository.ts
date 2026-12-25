import type { GradingStatus, Prisma, SubmissionStatus } from '@prisma/client';
import { prisma } from '../../../lib/prisma.js';
import { BadRequestError } from '../../../shared/errors/app-error.js';
import type { SubmissionQuery } from './results.schemas.js';
import { createActivityFilter, toNumber } from './results-query.helpers.js';

const exerciseStatuses = new Set(['PENDING', 'PROCESSING', 'GRADED', 'FAILED']);
const notebookStatuses = new Set(['CURRENT', 'LOCKED', 'FINALIZED']);
const processingStatuses = new Set(['PENDING', 'PROCESSING', 'PROCESSED', 'FAILED']);

function notebookStatus(row: { status: string; processing_status: string }) {
  return row.status === 'FINALIZED' ? row.status : row.processing_status;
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

function toIso(value: Date | string | null): string | null {
  if (!value) {
    return null;
  }

  return value instanceof Date ? value.toISOString() : value;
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
  if (query.status && !notebookStatuses.has(query.status) && !processingStatuses.has(query.status)) {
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
    if (processingStatuses.has(query.status)) {
      where.processing_status = query.status as 'PENDING' | 'PROCESSING' | 'PROCESSED' | 'FAILED';
      where.status = { not: 'FINALIZED' };
    } else {
      where.status = query.status as SubmissionStatus;
    }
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
            processing_status: true,
            aiDraft: { select: { generated_at: true } },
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
        status: notebookStatus(row),
        score: null,
        gradedAt: toIso(row.assessment?.reviewed_at ?? row.aiDraft?.generated_at ?? null),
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
          processing_status: true,
          aiDraft: { select: { generated_at: true } },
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
        const status = notebookStatus(submission);
        if (!query.status || query.status === status || query.status === submission.status) {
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
            status,
            score: null,
            gradedAt: toIso(submission.assessment?.reviewed_at ?? submission.aiDraft?.generated_at ?? null),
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
        analysis_version: true,
        analysis_requested_at: true,
        aiDraft: { select: { analysis_version: true, generated_at: true, suggestions: true, ocr_text: true } },
        files: { orderBy: { sort_order: 'asc' }, select: { id: true, sort_order: true } },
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


};
