import { afterEach, expect, it, vi } from 'vitest';
import { prisma } from '../../../../../backend/src/lib/prisma.js';
import { studentService } from '../../../../../backend/src/modules/student/student.service.js';

afterEach(() => vi.restoreAllMocks());

it('reads owner scores with only exercise type/title metadata and preserves saved progress', async () => {
  const points = [{ id: 'score', earned_points: 3, max_points: 5 }];
  const progress = [{ lesson_id: 'lesson', has_difficulty: true }];
  const read = vi.spyOn(prisma.lessonScoreResult, 'findMany').mockResolvedValue(points as never);
  const state = vi.spyOn(prisma.studentLessonProgress, 'findMany').mockResolvedValue(progress as never);
  await expect(studentService.getProfile('owner')).resolves.toEqual({ points, progress });
  expect(read).toHaveBeenCalledWith(expect.objectContaining({
    where: { student_id: 'owner' }, orderBy: [{ occurred_at: 'asc' }, { id: 'asc' }],
    include: expect.objectContaining({
      exerciseSubmission: { select: { activity: { select: { exercise_type: true, activity: { select: { title: true } } } } } },
      practiceSession: { select: { exercise_type: true } },
    }),
  }));
  expect(state).toHaveBeenCalledWith(expect.objectContaining({ where: { student_id: 'owner' } }));
});
