import { afterEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../../../../../backend/src/lib/prisma.js';
import {
  DefaultActivityAiDraftProvider,
  setAiDraftProvider,
} from '../../../../../backend/src/modules/teacher/activities/activity-ai-draft.provider.js';
import { studentPracticeService } from '../../../../../backend/src/modules/student/student-practice.service.js';

describe('Student practice session creation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setAiDraftProvider(new DefaultActivityAiDraftProvider());
  });

  it('stores generated questions with one-based sort orders required by the database', async () => {
    vi.spyOn(prisma.classroomEnrollment, 'findFirst').mockResolvedValue({ classroom_id: 'class-1' } as never);
    vi.spyOn(prisma.classroomSubject, 'findFirst').mockResolvedValue({ id: 'subject-link-1' } as never);
    vi.spyOn(prisma.lesson, 'findMany').mockResolvedValue([{ id: 'lesson-1', title: 'Thời Lý' }] as never);
    vi.spyOn(prisma.learningMaterial, 'findMany').mockResolvedValue([{
      id: 'm', file_name: 'Đại Việt.docx', lesson_id: 'lesson-1', lesson: { title: 'Thời Lý' },
      versions: [{ id: 'v1', version_no: 1, segments: [{ id: 'segment-1', content: 'Nhà Lý dời đô về Thăng Long.', ordinal: 1 }] }],
    }] as never);
    setAiDraftProvider({
      generateDraft: vi.fn().mockResolvedValue({
        status: 'READY',
        questions: [1, 2].map((number) => ({
          prompt: `Câu ${number}`,
          options: ['A', 'B', 'C', 'D'],
          answerKey: 'A',
          explanation: 'Giải thích',
          maxPoints: 1,
          lessonId: 'lesson-1',
          citations: [{ segmentId: 'segment-1', excerpt: 'Nhà Lý dời đô về Thăng Long.' }],
        })),
      }),
    });
    const create = vi.spyOn(prisma.selfPracticeSession, 'create').mockResolvedValue({ id: 'session-1', questions: [] } as never);

    await studentPracticeService.createPracticeSession('student-1', {
      classroomSubjectId: 'subject-link-1',
      lessonIds: ['lesson-1'],
      exerciseType: 'QUIZ',
      difficulty: 'INTERMEDIATE',
      questionCount: 2,
    });

    const input = create.mock.calls[0]?.[0];
    expect(input?.data.questions.create.map((question) => question.sort_order)).toEqual([1, 2]);
  });
});
