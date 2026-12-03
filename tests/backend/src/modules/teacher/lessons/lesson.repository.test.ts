import { describe, expect, it, vi } from 'vitest';

const transaction = vi.hoisted(() => vi.fn());
const requireAssignment = vi.hoisted(() => vi.fn());

vi.mock('../../../../../../backend/src/lib/prisma.js', () => ({ prisma: { $transaction: transaction } }));
vi.mock('../../../../../../backend/src/modules/teacher/access/teacher-subject.policy.js', () => ({
  requireAssignedSubjectForMutation: requireAssignment,
}));

import { lessonRepository } from '../../../../../../backend/src/modules/teacher/lessons/lesson.repository.js';

describe('publishLessonWithMaterials', () => {
  it('publishes the latest processed replacement and keeps old evidence intact', async () => {
    const tx = {
      $queryRaw: vi.fn(),
      lesson: {
        findUnique: vi.fn().mockResolvedValue({ classroom_subject_id: 'subject-1' }),
        update: vi.fn().mockResolvedValue({ id: 'lesson-1', status: 'PUBLISHED' }),
      },
      learningMaterial: {
        findMany: vi.fn().mockResolvedValue([{ id: 'material-1', active_version_id: 'version-1', activeVersion: { processing_status: 'PROCESSED' }, versions: [{ id: 'version-2', processing_status: 'PROCESSED', segments: [{ id: 'segment' }] }] }]),
        update: vi.fn(),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      materialVersion: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    };
    transaction.mockImplementation(async (callback) => callback(tx));
    requireAssignment.mockResolvedValue({});

    await lessonRepository.publishLessonWithMaterials('lesson-1', 'teacher-1');

    expect(tx.learningMaterial.update).toHaveBeenCalledWith({ where: { id: 'material-1' }, data: { active_version_id: 'version-2' } });
    expect(tx.$queryRaw).toHaveBeenCalledOnce();
    expect(tx.materialVersion.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['version-2'] }, processing_status: 'PROCESSED', published_at: null },
      data: { published_at: expect.any(Date) },
    });
  });
});

it.each(['PENDING', 'PROCESSING', 'FAILED', 'EMPTY'])('does not partially publish when the latest replacement is %s', async (state) => {
  const tx = {
    $queryRaw: vi.fn(),
    lesson: { findUnique: vi.fn().mockResolvedValue({ classroom_subject_id: 'cs' }), update: vi.fn() },
    learningMaterial: { findMany: vi.fn().mockResolvedValue([
      { id: 'ready', versions: [{ id: 'v2', processing_status: 'PROCESSED', segments: [{ id: 's2' }] }] },
      { id: 'blocked', versions: [{ id: 'v3', processing_status: state === 'EMPTY' ? 'PROCESSED' : state, segments: [] }] },
    ]), update: vi.fn(), updateMany: vi.fn() },
    materialVersion: { updateMany: vi.fn() },
  };
  transaction.mockImplementation(async (callback) => callback(tx));
  requireAssignment.mockResolvedValue({});
  await expect(lessonRepository.publishLessonWithMaterials('lesson', 'teacher')).rejects.toThrow('Tất cả học liệu');
  expect(tx.lesson.update).not.toHaveBeenCalled();
  expect(tx.learningMaterial.update).not.toHaveBeenCalled();
  expect(tx.materialVersion.updateMany).not.toHaveBeenCalled();
});
