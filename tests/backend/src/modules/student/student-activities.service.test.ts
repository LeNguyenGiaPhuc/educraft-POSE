import { afterEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../../../../../backend/src/lib/prisma.js';
import { studentService } from '../../../../../backend/src/modules/student/student.service.js';

describe('Student activities response', () => {
  afterEach(() => vi.restoreAllMocks());

  it('converts notebook file sizes to JSON-safe numbers', async () => {
    vi.spyOn(prisma.classroomEnrollment, 'findMany').mockResolvedValue([{ classroom_id: 'class-1' }] as never);
    vi.spyOn(prisma.activity, 'findMany').mockResolvedValue([{
      id: 'activity-1',
      exercise: null,
      notebookCheck: {
        criteria: [],
        periods: [{
          id: 'period-1',
          submissions: [{
            id: 'submission-1',
            files: [{ id: 'file-1', mime_type: 'image/png', byte_size: 1_024n, sort_order: 1 }],
            assessment: null,
          }],
        }],
      },
    }] as never);

    const result = await studentService.listActivities('student-1');
    const file = result[0]?.notebookCheck?.periods[0]?.submissions[0]?.files[0];

    expect(file?.byte_size).toBe(1_024);
    expect(() => JSON.stringify(result)).not.toThrow();
  });
});
