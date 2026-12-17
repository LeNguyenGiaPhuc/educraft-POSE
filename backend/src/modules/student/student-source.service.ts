import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { NotFoundError } from '../../shared/errors/app-error.js';
import { defaultStorageProvider } from '../storage/storage-factory.js';
import { normalizeUploadFileName } from '../storage/file-validation.js';

async function requireStudentSource(studentId: string, segmentId: string) {
  const segment = await prisma.materialSegment.findUnique({
    where: { id: segmentId },
    include: {
      materialVersion: {
        include: {
          material: {
            include: {
              lesson: {
                include: {
                  classroomSubject: { select: { classroom_id: true } },
                },
              },
            },
          },
        },
      },
    },
  });
  if (
    segment?.processing_status !== 'PROCESSED' ||
    segment.materialVersion.processing_status !== 'PROCESSED'
  ) {
    throw new NotFoundError('Không tìm thấy nguồn học liệu được phép xem');
  }
  const version = segment.materialVersion;
  const material = version.material;
  const lesson = material.lesson;
  const membership = await prisma.classroomEnrollment.findFirst({
    where: {
      student_id: studentId,
      classroom_id: lesson.classroomSubject.classroom_id,
    },
    select: { id: true },
  });
  if (!membership)
    throw new NotFoundError('Không tìm thấy nguồn học liệu được phép xem');

  if (
    material.status === 'PUBLISHED' &&
    lesson.status === 'PUBLISHED' &&
    version.published_at
  ) {
    const latest = await prisma.materialVersion.findFirst({
      where: {
        material_id: material.id,
        processing_status: 'PROCESSED',
        published_at: { not: null },
      },
      orderBy: { version_no: 'desc' },
      select: { id: true },
    });
    if (latest?.id === version.id) return segment;
  }

  // Retained evidence is readable only through an authorized saved reference.
  // This deliberately does not reuse the policy for NEW AI retrieval.
  const savedQuestion: Prisma.MaterialSegmentWhereInput = {
    questionCitations: { some: { question: {
      lesson_id: lesson.id,
      OR: [
        { practiceSession: { student_id: studentId, classroom_subject_id: lesson.classroom_subject_id } },
        { exerciseActivity: { activity: {
          classroom_subject_id: lesson.classroom_subject_id,
          published_at: { not: null }, status: { in: ['PUBLISHED', 'CLOSED'] },
        } } },
      ],
    } } },
  };
  const savedAnswer: Prisma.MaterialSegmentWhereInput = {
    answerCitations: { some: { answer: {
      question: { lesson_id: lesson.id },
      OR: [
        { exerciseSubmission: { student_id: studentId, activity: { activity: { classroom_subject_id: lesson.classroom_subject_id } } } },
        { practiceSession: { student_id: studentId, classroom_subject_id: lesson.classroom_subject_id } },
      ],
    } } },
  };
  const savedChat: Prisma.MaterialSegmentWhereInput = {
    messageCitations: { some: { message: {
      attributed_classroom_subject_id: lesson.classroom_subject_id,
      turn: { conversation: { student_id: studentId } },
    } } },
  };
  const reference = await prisma.materialSegment.findFirst({
    where: { id: segmentId, OR: [savedQuestion, savedAnswer, savedChat] }, select: { id: true },
  });
  if (!reference)
    throw new NotFoundError('Không tìm thấy nguồn học liệu được phép xem');
  return segment;
}

export const studentSourceService = {
  async readSource(studentId: string, segmentId: string) {
    const segment = await requireStudentSource(studentId, segmentId);
    const version = segment.materialVersion;
    return {
      segmentId: segment.id,
      lesson: {
        id: version.material.lesson.id,
        title: version.material.lesson.title,
      },
      material: {
        id: version.material.id,
        name: normalizeUploadFileName(version.file_name ?? version.material.file_name),
      },
      version: { id: version.id, number: version.version_no },
      position: {
        type: segment.position_type,
        index: segment.position_index,
        label: segment.position_label,
      },
      content: segment.content,
    };
  },
  async downloadSource(studentId: string, segmentId: string) {
    const segment = await requireStudentSource(studentId, segmentId);
    const version = segment.materialVersion;
    return {
      buffer: await defaultStorageProvider.open(version.storage_key),
      fileName: normalizeUploadFileName(version.file_name ?? version.material.file_name),
      mimeType: version.mime_type,
    };
  },
};
