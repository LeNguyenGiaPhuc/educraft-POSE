import { findPublishedSourceSegments } from '../../learning-sources/learning-source.repository.js';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../../lib/prisma.js';
import { exerciseDeadlineSourceKey } from './exercise-deadline-event.repository.js';

export const activityReadRepository = {
  async findReminderContext(activityId: string) {
    const activity = await prisma.activity.findUnique({
      where: { id: activityId },
      select: {
        title: true,
        kind: true,
        status: true,
        closes_at: true,
        deadline_version: true,
        classroomSubject: {
          select: { classroom: { select: { id: true, status: true } } },
        },
        exercise: {
          select: { submissions: { select: { student_id: true } } },
        },
      },
    });
    if (!activity?.closes_at || activity.kind !== 'EXERCISE') return null;
    return {
      title: activity.title,
      classroomId: activity.classroomSubject.classroom.id,
      classroomStatus: activity.classroomSubject.classroom.status,
      isOpen: activity.status === 'PUBLISHED',
      deadline: activity.closes_at,
      deadlineVersion: activity.deadline_version,
      submittedStudentIds: activity.exercise?.submissions.map(({ student_id }) => student_id) ?? [],
    };
  },

  async listActivities(classroomSubjectId: string) {
    return prisma.activity.findMany({
      where: {
        classroom_subject_id: classroomSubjectId,
        kind: 'EXERCISE',
      },
      orderBy: { created_at: 'desc' },
      include: {
        exercise: {
          include: {
            _count: {
              select: {
                submissions: true,
                questions: true,
              },
            },
          },
        },
        createdBy: {
          select: {
            id: true,
            full_name: true,
          },
        },
      },
    });
  },

  async findActivityById(
    activityId: string,
    client: Pick<Prisma.TransactionClient, 'activity'> = prisma
  ) {
    return client.activity.findUnique({
      where: { id: activityId },
      include: {
        exercise: {
          include: {
            lessons: {
              include: {
                lesson: true,
              },
            },
            questions: {
              orderBy: { sort_order: 'asc' },
              include: {
                citations: {
                  include: {
                    segment: true,
                  },
                },
              },
            },
            _count: {
              select: {
                submissions: true,
              },
            },
          },
        },
        scheduleEvents: {
          where: { source_key: exerciseDeadlineSourceKey(activityId) },
          orderBy: { updated_at: 'desc' },
        },
        classroomSubject: {
          include: {
            classroom: true,
            subject: true,
          },
        },
        createdBy: {
          select: {
            id: true,
            full_name: true,
          },
        },
      },
    });
  },

  async findSubmissions(activityId: string) {
    return prisma.exerciseSubmission.findMany({
      where: { activity_id: activityId },
      orderBy: { submitted_at: 'asc' },
      include: {
        student: {
          select: {
            id: true,
            full_name: true,
            username: true,
          },
        },
      },
    });
  },

  async findEligibleSegments(classroomSubjectId: string, lessonIds: string[]) {
    const sources = await findPublishedSourceSegments({ classroomSubjectId, lessonIds });
    return sources.map(source => ({
      id: source.id, content: source.content,
      materialVersion: { id: source.versionId, material: {
        id: source.materialId, lesson_id: source.lessonId, active_version_id: source.versionId, file_name: source.materialName,
      } },
    }));
  },
};
