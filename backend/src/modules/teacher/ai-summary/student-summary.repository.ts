import type { Prisma } from '@prisma/client';
import { prisma } from '../../../lib/prisma.js';
import { retryFailedJob } from '../../automation/automation-job.repository.js';
import { requireAssignedSubjectForMutation, assertCurrentSummaryContext } from '../access/teacher-subject.policy.js';
import { NotFoundError } from '../../../shared/errors/app-error.js';

function jsonArray(value: Prisma.JsonValue): unknown[] {
  return Array.isArray(value) ? value : [];
}

export const studentSummaryRepository = {
  async find(studentId: string, classroomSubjectId: string) {
    return prisma.studentSubjectAISummary.findUnique({
      where: {
        student_id_classroom_subject_id: {
          student_id: studentId,
          classroom_subject_id: classroomSubjectId,
        },
      },
      select: {
        status: true, summary: true, topics: true, learning_signals: true,
        prompt_count: true, requested_version: true, processed_version: true,
        generated_at: true,
      },
    });
  },

  async retryFailed(studentId: string, classroomSubjectId: string, now: Date, actorId: string) {
    return prisma.$transaction(async (tx) => {
      const context = await requireAssignedSubjectForMutation(tx, actorId, classroomSubjectId);
      assertCurrentSummaryContext(context);
      const enrollment = await tx.classroomEnrollment.findFirst({ where: { student_id: studentId, classroom_id: context.classroomId }, select: { id: true } });
      if (!enrollment) throw new NotFoundError('Không tìm thấy học sinh trong lớp được phân công');
      const record = await tx.studentSubjectAISummary.findUnique({
        where: {
          student_id_classroom_subject_id: {
            student_id: studentId,
            classroom_subject_id: classroomSubjectId,
          },
        },
        select: { id: true, status: true, requested_version: true },
      });
      if (!record) return null;
      if (record.status === 'PENDING' || record.status === 'PROCESSING') {
        return { status: record.status, requestedVersion: record.requested_version };
      }
      if (record.status !== 'FAILED') {
        return { status: record.status, requestedVersion: record.requested_version };
      }
      const dedupeKey = `student-ai-summary:${studentId}:${classroomSubjectId}:v${record.requested_version}`;
      const retried = await retryFailedJob(tx, dedupeKey, now);
      if (!retried) return { status: record.status, requestedVersion: record.requested_version };
      await tx.studentSubjectAISummary.update({
        where: { id: record.id },
        data: { status: 'PENDING', requested_at: now, last_error_code: null },
      });
      return { status: 'PENDING' as const, requestedVersion: record.requested_version };
    });
  },

  async claim(studentId: string, classroomSubjectId: string, requestedVersion: number) {
    return prisma.$transaction(async (tx) => {
      const record = await tx.studentSubjectAISummary.findUnique({
        where: { student_id_classroom_subject_id: { student_id: studentId, classroom_subject_id: classroomSubjectId } },
        include: { classroomSubject: { select: { subject: { select: { name: true } } } } },
      });
      if (!record || record.requested_version < requestedVersion) return null;
      if (record.status === 'PROCESSING') return { busy: true as const };
      if (record.status === 'READY' && record.processed_version >= record.requested_version) {
        return null;
      }
      const claimed = await tx.studentSubjectAISummary.updateMany({
        where: {
          id: record.id,
          status: { in: ['PENDING', 'FAILED'] },
          requested_version: record.requested_version,
        },
        data: { status: 'PROCESSING', last_error_code: null },
      });
      if (claimed.count !== 1) return null;
      return {
        busy: false as const,
        id: record.id,
        requestedVersion: record.requested_version,
        processedVersion: record.processed_version,
        summary: record.summary,
        topics: jsonArray(record.topics) as Array<{ label: string; count: number }>,
        subjectName: record.classroomSubject.subject.name,
      };
    });
  },

  async findPrompts(studentId: string, classroomSubjectId: string) {
    const rows = await prisma.aIMessage.findMany({
      where: {
        role: 'USER',
        attributed_classroom_subject_id: classroomSubjectId,
        turn: { status: 'ANSWERED', conversation: { student_id: studentId } },
      },
      orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
      select: { id: true, content: true, created_at: true },
    });
    return rows.map((row) => ({ messageId: row.id, content: row.content, createdAt: row.created_at }));
  },

  async saveResult(input: {
    id: string;
    requestedVersion: number;
    summary: string;
    topics: Array<{ label: string; count: number }>;
    learningSignals: string[];
    promptCount: number;
    lastMessage: { id: string; createdAt: Date } | null;
    generatedAt: Date;
  }): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const current = await tx.studentSubjectAISummary.findUnique({
        where: { id: input.id }, select: { requested_version: true },
      });
      if (!current) return;
      await tx.studentSubjectAISummary.update({
        where: { id: input.id },
        data: {
          status: current.requested_version === input.requestedVersion ? 'READY' : 'PENDING',
          summary: input.summary,
          topics: input.topics,
          learning_signals: input.learningSignals,
          prompt_count: input.promptCount,
          processed_version: input.requestedVersion,
          last_processed_message_id: input.lastMessage?.id ?? null,
          last_processed_message_at: input.lastMessage?.createdAt ?? null,
          generated_at: input.generatedAt,
          last_error_code: null,
        },
      });
    });
  },

  async fail(id: string, requestedVersion: number, errorCode: string, terminal: boolean) {
    await prisma.studentSubjectAISummary.updateMany({
      where: { id, requested_version: requestedVersion, status: 'PROCESSING' },
      data: { status: terminal ? 'FAILED' : 'PENDING', last_error_code: errorCode },
    });
  },
};
