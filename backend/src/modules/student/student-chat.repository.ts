import { prisma } from '../../lib/prisma.js';
import { enqueueJob } from '../automation/automation-job.repository.js';
import type { StudentChatCursor } from './student-chat.schemas.js';

export const studentChatRepository = {
  async findCurrentSubject(studentId: string, classroomSubjectId: string) {
    return prisma.classroomSubject.findFirst({
      where: {
        id: classroomSubjectId,
        classroom: {
          status: 'ACTIVE',
          enrollments: { some: { student_id: studentId, left_at: null } },
        },
      },
      select: {
        id: true,
        classroom_id: true,
        subject: { select: { name: true } },
      },
    });
  },

  async findOrCreateConversation(studentId: string, classroomId: string) {
    const existing = await prisma.aIConversation.findFirst({
      where: { student_id: studentId, classroom_id: classroomId },
      orderBy: [{ updated_at: 'desc' }, { id: 'desc' }],
      select: { id: true, classroom_id: true },
    });
    if (existing) return existing;
    return prisma.aIConversation.create({
      data: { student_id: studentId, classroom_id: classroomId },
      select: { id: true, classroom_id: true },
    });
  },

  async findEligibleSources(classroomSubjectId: string) {
    return prisma.materialSegment.findMany({
      where: {
        processing_status: 'PROCESSED',
        materialVersion: {
          processing_status: 'PROCESSED',
          published_at: { not: null },
          material: {
            status: 'PUBLISHED',
            lesson: { status: 'PUBLISHED', classroom_subject_id: classroomSubjectId },
          },
        },
      },
      take: 80,
      orderBy: [{ ordinal: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        content: true,
        position_label: true,
        materialVersion: {
          select: {
            material: {
              select: { file_name: true, lesson: { select: { title: true } } },
            },
          },
        },
      },
    });
  },

  async findSubjectHistory(studentId: string, classroomSubjectId: string) {
    return prisma.aIChatTurn.findMany({
      where: {
        status: 'ANSWERED',
        conversation: { student_id: studentId },
        messages: { some: { role: 'USER', attributed_classroom_subject_id: classroomSubjectId } },
      },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      take: 5,
      include: {
        messages: {
          orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
          select: { role: true, content: true },
        },
      },
    });
  },

  async createPendingTurn(
    conversationId: string,
    classroomSubjectId: string,
    question: string
  ) {
    return prisma.$transaction(async (tx) => {
      const turn = await tx.aIChatTurn.create({
        data: {
          conversation_id: conversationId,
          status: 'PENDING',
          messages: {
            create: {
              role: 'USER',
              content: question,
              attributed_classroom_subject_id: classroomSubjectId,
            },
          },
        },
        select: { id: true, status: true, created_at: true },
      });
      await tx.aIConversation.update({
        where: { id: conversationId },
        data: { updated_at: new Date() },
      });
      return turn;
    });
  },

  async completeTurn(input: {
    turnId: string;
    studentId: string;
    classroomSubjectId: string;
    answer: string;
    citations: Array<{ segmentId: string; excerpt: string }>;
  }) {
    return prisma.$transaction(async (tx) => {
      const assistant = await tx.aIMessage.create({
        data: {
          turn_id: input.turnId,
          role: 'ASSISTANT',
          content: input.answer,
          attributed_classroom_subject_id: input.classroomSubjectId,
          citations: {
            create: input.citations.map((citation) => ({
              segment_id: citation.segmentId,
              excerpt: citation.excerpt,
            })),
          },
        },
        select: { id: true },
      });
      const completedAt = new Date();
      await tx.aIChatTurn.update({
        where: { id: input.turnId },
        data: { status: 'ANSWERED', completed_at: completedAt },
      });
      const summary = await tx.studentSubjectAISummary.upsert({
        where: {
          student_id_classroom_subject_id: {
            student_id: input.studentId,
            classroom_subject_id: input.classroomSubjectId,
          },
        },
        update: {
          status: 'PENDING',
          requested_version: { increment: 1 },
          requested_at: completedAt,
          last_error_code: null,
        },
        create: {
          student_id: input.studentId,
          classroom_subject_id: input.classroomSubjectId,
          status: 'PENDING',
          requested_version: 1,
          requested_at: completedAt,
        },
        select: { requested_version: true },
      });
      await enqueueJob(tx, {
        type: 'STUDENT_AI_SUMMARY',
        dedupeKey: `student-ai-summary:${input.studentId}:${input.classroomSubjectId}:v${summary.requested_version}`,
        payload: {
          schemaVersion: 1,
          studentId: input.studentId,
          classroomSubjectId: input.classroomSubjectId,
          requestedVersion: summary.requested_version,
        },
        maxAttempts: 3,
      });
      return {
        messageId: assistant.id,
        completedAt,
        summaryRequestedVersion: summary.requested_version,
      };
    });
  },

  async failTurn(turnId: string, message: string) {
    return prisma.$transaction(async (tx) => {
      await tx.aIMessage.create({
        data: { turn_id: turnId, role: 'ASSISTANT', content: message },
      });
      const completedAt = new Date();
      await tx.aIChatTurn.update({
        where: { id: turnId },
        data: { status: 'FAILED', completed_at: completedAt },
      });
      return { completedAt };
    });
  },

  async findOwnedMessages(
    studentId: string,
    input: { limit: number; before?: StudentChatCursor }
  ) {
    const beforeDate = input.before ? new Date(input.before.createdAt) : null;
    return prisma.aIMessage.findMany({
      where: {
        turn: { conversation: { student_id: studentId } },
        ...(input.before && beforeDate ? {
          OR: [
            { created_at: { lt: beforeDate } },
            { created_at: beforeDate, id: { lt: input.before.id } },
          ],
        } : {}),
      },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      take: input.limit + 1,
      include: {
        turn: { select: { conversation_id: true, status: true } },
        citations: {
          include: {
            segment: {
              select: {
                position_label: true,
                materialVersion: {
                  select: {
                    material: {
                      select: {
                        file_name: true,
                        lesson: { select: { title: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
  },

  async findActiveSubjects(studentId: string) {
    return prisma.classroomSubject.findMany({
      where: {
        classroom: {
          status: 'ACTIVE',
          enrollments: { some: { student_id: studentId, left_at: null } },
        },
      },
      orderBy: [{ subject: { name: 'asc' } }, { id: 'asc' }],
      select: {
        id: true,
        classroom_id: true,
        subject: { select: { name: true } },
        classroom: { select: { name: true } },
      },
    });
  },
};
