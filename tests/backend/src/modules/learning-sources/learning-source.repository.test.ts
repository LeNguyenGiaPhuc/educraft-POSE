import { afterEach, expect, it, vi } from 'vitest';
import { prisma } from '../../../../../backend/src/lib/prisma.js';
import { findPublishedSourceSegments } from '../../../../../backend/src/modules/learning-sources/learning-source.repository.js';

afterEach(() => vi.restoreAllMocks());
it('queries the latest published version and applies a stable cap after selecting eligible sources', async () => {
  const query = vi.spyOn(prisma.learningMaterial, 'findMany').mockResolvedValue([{
    id: 'm', file_name: 'Demo.docx', lesson_id: 'lesson', lesson: { title: 'Demo' },
    versions: [{ id: 'v2', version_no: 2, file_name: 'Replacement.pdf', segments: [
      { id: 'b', content: 'New B', ordinal: 2, position_label: 'Đoạn 2', position_type: 'PARAGRAPH', position_index: 2 },
      { id: 'a', content: 'New A', ordinal: 1, position_label: 'Đoạn 1', position_type: 'PARAGRAPH', position_index: 1 },
    ] }],
  }] as never);
  const sources = await findPublishedSourceSegments({ classroomSubjectId: 'cs', lessonIds: ['lesson'], limit: 1 });
  expect(sources.map(s => [s.id, s.versionId])).toEqual([['a', 'v2']]);
  expect(sources[0].materialName).toBe('Replacement.pdf');
  expect(query).toHaveBeenCalledWith(expect.objectContaining({
    where: { status: 'PUBLISHED', lesson: { classroom_subject_id: 'cs', status: 'PUBLISHED', id: { in: ['lesson'] } } },
    select: expect.objectContaining({ versions: expect.objectContaining({
      where: { processing_status: 'PROCESSED', published_at: { not: null } },
      orderBy: { version_no: 'desc' }, take: 1,
    }) }),
  }));
});

it('caps 80 sources deterministically across materials with equal ordinals using the transaction client', async () => {
  const globalQuery = vi.spyOn(prisma.learningMaterial, 'findMany');
  const tx = { learningMaterial: { findMany: vi.fn().mockResolvedValue([
    { id: 'empty', file_name: 'Draft replacement', lesson_id: 'lesson', lesson: { title: 'Demo' }, versions: [] },
    ...['b', 'a'].map(material => ({ id: material, file_name: material, lesson_id: 'lesson', lesson: { title: 'Demo' }, versions: [{ id: `${material}-v2`, version_no: 2,
      segments: Array.from({ length: 50 }, (_, index) => ({ id: `${material}-${String(index).padStart(2, '0')}`, content: 'Published V2', ordinal: index, position_type: 'PAGE', position_index: index, position_label: `Trang ${index}` })),
    }] })),
  ]) } };
  const sources = await findPublishedSourceSegments({ classroomSubjectId: 'cs', limit: 80 }, tx as never);
  expect(sources).toHaveLength(80);
  expect(sources.slice(0, 4).map(source => source.id)).toEqual(['a-00', 'b-00', 'a-01', 'b-01']);
  expect(sources.every(source => source.versionNo === 2)).toBe(true);
  expect(globalQuery).not.toHaveBeenCalled();
});
