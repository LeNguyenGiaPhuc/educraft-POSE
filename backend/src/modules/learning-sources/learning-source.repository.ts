import type { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';

export type PublishedSourceSegment = {
  id: string;
  content: string;
  positionLabel: string;
  positionType: string;
  positionIndex: number;
  ordinal: number;
  lessonId: string;
  lessonTitle: string;
  materialId: string;
  materialName: string;
  versionId: string;
  versionNo: number;
};

/** Only for new retrieval; saved citations retain their original segment/version. */
export async function findPublishedSourceSegments(
  input: { classroomSubjectId: string; lessonIds?: string[]; limit?: number },
  client: Pick<Prisma.TransactionClient, 'learningMaterial'> = prisma,
): Promise<PublishedSourceSegment[]> {
  const materials = await client.learningMaterial.findMany({
    where: {
      status: 'PUBLISHED',
      lesson: {
        classroom_subject_id: input.classroomSubjectId,
        status: 'PUBLISHED',
        ...(input.lessonIds ? { id: { in: input.lessonIds } } : {}),
      },
    },
    select: {
      id: true,
      file_name: true,
      lesson_id: true,
      lesson: { select: { title: true } },
      versions: {
        where: { processing_status: 'PROCESSED', published_at: { not: null } },
        orderBy: { version_no: 'desc' },
        take: 1,
        select: {
          id: true,
          version_no: true,
          file_name: true,
          segments: {
            where: { processing_status: 'PROCESSED' },
            select: {
              id: true,
              content: true,
              ordinal: true,
              position_label: true,
              position_type: true,
              position_index: true,
            },
          },
        },
      },
    },
  });
  const sources: PublishedSourceSegment[] = [];
  for (const material of materials) {
    const version = material.versions[0];
    if (!version) continue;
    for (const segment of version.segments)
      sources.push({
        id: segment.id,
        content: segment.content,
        ordinal: segment.ordinal,
        positionLabel: segment.position_label,
        positionType: segment.position_type,
        positionIndex: segment.position_index,
        lessonId: material.lesson_id,
        lessonTitle: material.lesson.title,
        materialId: material.id,
        materialName: version.file_name ?? material.file_name,
        versionId: version.id,
        versionNo: version.version_no,
      });
  }
  sources.sort((a, b) => a.ordinal - b.ordinal || a.id.localeCompare(b.id));
  return input.limit === undefined ? sources : sources.slice(0, input.limit);
}
