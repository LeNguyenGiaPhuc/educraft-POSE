import { afterEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../../../../../backend/src/lib/prisma.js';
import { studentService } from '../../../../../backend/src/modules/student/student.service.js';
import { studentTutorAiProvider } from '../../../../../backend/src/modules/student/student-tutor-ai.provider.js';

const lessonId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const studentId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const segmentId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const lesson = {
  id: lessonId,
  title: 'Thời Lý',
  subject: { id: 'subject-link-1', name: 'Lịch sử' },
  classroom: { id: 'class-1', status: 'ACTIVE' },
  materials: [{ id: 'material-1', name: 'Đại Việt.docx', versions: [{
    id: 'version-1', number: 1, processingStatus: 'PROCESSED', publishedAt: '2026-11-29T00:00:00.000Z',
    sources: [{ id: segmentId, position: 'Trang 1', content: 'Nhà Lý dời đô về Thăng Long năm 1010.' }],
  }] }],
};

describe('Student lesson summary', () => {
  afterEach(() => vi.restoreAllMocks());

  it('summarizes only a current, published lesson and returns verified source labels', async () => {
    vi.spyOn(studentService, 'getLesson').mockResolvedValue(lesson as never);
    vi.spyOn(prisma.classroomEnrollment, 'findFirst').mockResolvedValue({ id: 'enrollment-1' } as never);
    const ai = vi.spyOn(studentTutorAiProvider, 'answer').mockResolvedValue({
      answerType: 'GROUNDED',
      answer: 'Nhà Lý dời đô về Thăng Long.',
      citations: [{ segmentId, excerpt: 'Nhà Lý dời đô về Thăng Long năm 1010.' }],
    });

    const result = await studentService.summarizeLesson(studentId, lessonId);

    expect(ai).toHaveBeenCalledWith(expect.objectContaining({
      purpose: 'SUMMARY',
      subjectName: 'Lịch sử',
      history: [],
      sources: [{ id: segmentId, label: 'Đại Việt.docx · Trang 1', content: 'Nhà Lý dời đô về Thăng Long năm 1010.' }],
    }));
    expect(result).toEqual({
      summary: 'Nhà Lý dời đô về Thăng Long.',
      sources: [{ segmentId, materialName: 'Đại Việt.docx', position: 'Trang 1', excerpt: 'Nhà Lý dời đô về Thăng Long năm 1010.' }],
    });
  });

  it('rejects archived classes and lessons without usable published sources before calling AI', async () => {
    const ai = vi.spyOn(studentTutorAiProvider, 'answer');
    vi.spyOn(studentService, 'getLesson').mockResolvedValueOnce({ ...lesson, classroom: { ...lesson.classroom, status: 'ARCHIVED' } } as never)
      .mockResolvedValueOnce({ ...lesson, materials: [] } as never);
    vi.spyOn(prisma.classroomEnrollment, 'findFirst').mockResolvedValue({ id: 'enrollment-1' } as never);

    await expect(studentService.summarizeLesson(studentId, lessonId)).rejects.toMatchObject({ statusCode: 403 });
    await expect(studentService.summarizeLesson(studentId, lessonId)).rejects.toMatchObject({ statusCode: 400 });
    expect(ai).not.toHaveBeenCalled();
  });

  it('rejects a former member of an active class', async () => {
    vi.spyOn(studentService, 'getLesson').mockResolvedValue(lesson as never);
    vi.spyOn(prisma.classroomEnrollment, 'findFirst').mockResolvedValue(null);
    const ai = vi.spyOn(studentTutorAiProvider, 'answer');

    await expect(studentService.summarizeLesson(studentId, lessonId)).rejects.toMatchObject({ statusCode: 403 });
    expect(ai).not.toHaveBeenCalled();
  });
});
