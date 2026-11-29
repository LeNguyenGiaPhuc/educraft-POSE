import { describe, expect, it, vi } from 'vitest';

const transaction = vi.hoisted(() => vi.fn());
const requireAssignment = vi.hoisted(() => vi.fn());

vi.mock('../../../../../../backend/src/lib/prisma.js', () => ({ prisma: { $transaction: transaction } }));
vi.mock('../../../../../../backend/src/modules/teacher/access/teacher-subject.policy.js', () => ({
  requireAssignedSubjectForMutation: requireAssignment,
}));

import { lessonRepository } from '../../../../../../backend/src/modules/teacher/lessons/lesson.repository.js';

describe('publishLessonWithMaterials', () => {
  it('publishes the processed active material version with the lesson', async () => {
    const tx = {
      lesson: {
        findUnique: vi.fn().mockResolvedValue({ classroom_subject_id: 'subject-1' }),
        update: vi.fn().mockResolvedValue({ id: 'lesson-1', status: 'PUBLISHED' }),
      },
      learningMaterial: {
        findMany: vi.fn().mockResolvedValue([{ id: 'material-1', active_version_id: 'version-1', activeVersion: { processing_status: 'PROCESSED' } }]),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      materialVersion: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    };
    transaction.mockImplementation(async (callback) => callback(tx));
    requireAssignment.mockResolvedValue({});

    await lessonRepository.publishLessonWithMaterials('lesson-1', 'teacher-1');

    expect(tx.materialVersion.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['version-1'] }, processing_status: 'PROCESSED', published_at: null },
      data: { published_at: expect.any(Date) },
    });
  });
});
