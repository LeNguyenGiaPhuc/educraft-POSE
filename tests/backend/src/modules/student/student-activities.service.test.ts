import { afterEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../../../../../backend/src/lib/prisma.js';
import { studentService } from '../../../../../backend/src/modules/student/student.service.js';
import { studentNotebookService } from '../../../../../backend/src/modules/student/student-notebook.service.js';
import { defaultStorageProvider } from '../../../../../backend/src/modules/storage/storage-factory.js';

describe('Student activities response', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([['CURRENT', 2, true], ['LOCKED', 2, true], ['CURRENT', 1, false]])(
    'shows only feedback for the current images (%s, version %i)', async (status, version, visible) => {
      vi.spyOn(prisma.classroomEnrollment, 'findMany').mockResolvedValue([{ classroom_id: 'class-1' }] as never);
      const submission = {
        status, processing_status: 'PROCESSED', analysis_version: 2, files: [], assessment: null,
        aiDraft: {
          analysis_version: version, generated_at: new Date(), ocr_text: 'Teacher transcript',
          suggestions: [{ criterionId: 'c1', status: 'NEEDS_SUPPLEMENTATION', note: 'Missing heading' }],
        },
      };
      vi.spyOn(prisma.activity, 'findMany').mockResolvedValue([{
        notebookCheck: { criteria: [{ id: 'c1', content: 'Heading' }, { id: 'c2', content: 'Notes' }],
          periods: [{ submissions: [submission] }] },
      }] as never);
      const [activity] = await studentService.listActivities('student-1');
      const entry = activity?.notebookCheck?.periods[0]?.submissions[0];
      expect(entry).not.toHaveProperty('aiDraft');
      expect(entry?.assessment?.results.map(row => row.status) ?? null)
        .toEqual(visible ? ['NEEDS_SUPPLEMENTATION', 'UNDETERMINED'] : null);
    }
  );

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

  it('rejects an upload if the teacher closes the period before the save acquires the lock', async () => {
    const activity = {
      id: 'activity-1',
      classroomSubject: { classroom_id: 'class-1', classroom: { status: 'ACTIVE' } },
      notebookCheck: { periods: [{ id: 'period-1', closed_at: null, due_at: new Date(Date.now() + 60_000) }] },
    };
    vi.spyOn(prisma.activity, 'findFirst').mockResolvedValue(activity as never);
    vi.spyOn(prisma.classroomEnrollment, 'findFirst').mockResolvedValue({ id: 'enrollment-1' } as never);
    vi.spyOn(prisma.notebookSubmission, 'findUnique').mockResolvedValue(null);
    vi.spyOn(defaultStorageProvider, 'put').mockResolvedValue();
    vi.spyOn(defaultStorageProvider, 'delete').mockResolvedValue();
    const create = vi.fn();
    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback({
      $queryRaw: vi.fn().mockResolvedValueOnce([{ id: 'activity-1' }]).mockResolvedValueOnce([]),
      activity: { findFirst: vi.fn().mockResolvedValue(activity) },
      classroomEnrollment: { findFirst: vi.fn().mockResolvedValue({ id: 'enrollment-1' }) },
      notebookSubmission: { findUnique: vi.fn().mockResolvedValue(null), create },
    }));
    await expect(studentNotebookService.saveNotebookImages('student-1', 'activity-1', [{
      originalname: 'notebook.png', mimetype: 'image/png', size: 8,
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    }], 'replace')).rejects.toThrow('Thời gian nộp đã đóng');
    expect(create).not.toHaveBeenCalled();
  });

  it('creates a versioned notebook submission and enqueues analysis in the same transaction', async () => {
    const activity = {
      id: 'activity-1',
      classroomSubject: { classroom_id: 'class-1', classroom: { status: 'ACTIVE' } },
      notebookCheck: {
        periods: [{
          id: 'period-1',
          closed_at: null,
          due_at: new Date(Date.now() + 60_000),
        }],
      },
    };
    vi.spyOn(prisma.activity, 'findFirst').mockResolvedValue(activity as never);
    vi.spyOn(prisma.classroomEnrollment, 'findFirst').mockResolvedValue({ id: 'enrollment-1' } as never);
    vi.spyOn(prisma.notebookSubmission, 'findUnique').mockResolvedValue(null);
    vi.spyOn(defaultStorageProvider, 'put').mockResolvedValue();
    vi.spyOn(defaultStorageProvider, 'delete').mockResolvedValue();
    const jobUpsert = vi.fn().mockResolvedValue({ count: 1 });
    const createSubmission = vi.fn().mockResolvedValue({
      id: 'submission-1',
      status: 'CURRENT',
      submitted_at: new Date(),
      updated_at: new Date(),
      analysis_version: 1,
      files: [{ id: 'file-1', mime_type: 'image/png', sort_order: 1 }],
    });
    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback({
      $queryRaw: vi.fn().mockResolvedValue([{ id: 'period-1' }]),
      activity: { findFirst: vi.fn().mockResolvedValue(activity) },
      classroomEnrollment: { findFirst: vi.fn().mockResolvedValue({ id: 'enrollment-1' }) },
      notebookSubmission: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: createSubmission,
      },
      automationJob: { createMany: jobUpsert },
    }));

    await studentNotebookService.saveNotebookImages('student-1', 'activity-1', [{
      originalname: 'notebook.png',
      mimetype: 'image/png',
      size: 8,
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    }], 'replace');

    expect(createSubmission).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ analysis_version: 1 }),
    }));
    expect(jobUpsert).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        dedupe_key: 'notebook-analysis:submission-1:1',
        job_type: 'NOTEBOOK_ANALYSIS',
      }),
    }));
  });

  it('invalidates the old draft, increments the version, and enqueues only the new version', async () => {
    const activity = {
      id: 'activity-1',
      classroomSubject: { classroom_id: 'class-1', classroom: { status: 'ACTIVE' } },
      notebookCheck: {
        periods: [{ id: 'period-1', closed_at: null, due_at: new Date(Date.now() + 60_000) }],
      },
    };
    const existing = {
      id: 'submission-1',
      status: 'CURRENT',
      analysis_version: 1,
      files: [{ id: 'old-file', storage_key: 'old.png' }],
    };
    vi.spyOn(prisma.activity, 'findFirst').mockResolvedValue(activity as never);
    vi.spyOn(prisma.classroomEnrollment, 'findFirst').mockResolvedValue({ id: 'enrollment-1' } as never);
    vi.spyOn(prisma.notebookSubmission, 'findUnique').mockResolvedValue(existing as never);
    vi.spyOn(defaultStorageProvider, 'put').mockResolvedValue();
    vi.spyOn(defaultStorageProvider, 'delete').mockResolvedValue();
    const deleteDraft = vi.fn().mockResolvedValue({ count: 1 });
    const updateSubmission = vi.fn().mockResolvedValue({
      ...existing,
      analysis_version: 2,
      submitted_at: new Date(),
      updated_at: new Date(),
      files: [{ id: 'new-file', mime_type: 'image/png', sort_order: 1 }],
    });
    const jobUpsert = vi.fn().mockResolvedValue({ count: 1 });
    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback({
      $queryRaw: vi.fn().mockResolvedValue([{ id: 'period-1' }]),
      activity: { findFirst: vi.fn().mockResolvedValue(activity) },
      classroomEnrollment: { findFirst: vi.fn().mockResolvedValue({ id: 'enrollment-1' }) },
      notebookSubmission: {
        findUnique: vi.fn().mockResolvedValue(existing),
        update: updateSubmission,
      },
      notebookSubmissionFile: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
      notebookAIDraft: { deleteMany: deleteDraft },
      automationJob: { createMany: jobUpsert },
    }));

    await studentNotebookService.saveNotebookImages('student-1', 'activity-1', [{
      originalname: 'replacement.png',
      mimetype: 'image/png',
      size: 8,
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    }], 'replace');

    expect(deleteDraft).toHaveBeenCalledWith({ where: { submission_id: 'submission-1' } });
    expect(updateSubmission).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ analysis_version: { increment: 1 } }),
    }));
    expect(jobUpsert).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ dedupe_key: 'notebook-analysis:submission-1:2' }),
    }));
  });

  it('accepts a written submission and enqueues grading without waiting for AI', async () => {
    const question = {
      id: 'question-1', lesson_id: 'lesson-1', prompt: 'Câu hỏi', answer_key: null,
      explanation: '', max_points: 4, marking_criteria: 'Nêu đúng hai ý', citations: [],
    };
    const activity = {
      id: 'activity-1', kind: 'EXERCISE', status: 'PUBLISHED',
      published_at: new Date(), closes_at: new Date(Date.now() + 60_000),
      classroom_subject_id: 'subject-1',
      classroomSubject: { classroom_id: 'class-1', classroom: { status: 'ACTIVE' } },
      exercise: { exercise_type: 'WRITTEN', questions: [question] },
    };
    const createSubmission = vi.fn().mockResolvedValue({
      id: 'submission-1', submitted_at: new Date(), grading_status: 'PENDING',
      total_score: null, answers: [{ id: 'answer-1' }],
    });
    const jobUpsert = vi.fn().mockResolvedValue({ count: 1 });
    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback({
      $queryRaw: vi.fn(),
      activity: { findFirst: vi.fn().mockResolvedValue(activity) },
      classroomEnrollment: { findFirst: vi.fn().mockResolvedValue({ id: 'enrollment-1' }) },
      exerciseSubmission: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: createSubmission,
      },
      automationJob: { createMany: jobUpsert },
    }));

    await expect(studentService.submitExercise('student-1', 'activity-1', {
      answers: [{ questionId: 'question-1', answer: 'Bài làm' }],
    })).resolves.toEqual(expect.objectContaining({
      id: 'submission-1', gradingStatus: 'PENDING', totalScore: null,
    }));

    expect(createSubmission).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        grading_version: 1,
        grading_status: 'PENDING',
        total_score: null,
        aiDraft: { create: expect.objectContaining({ grading_version: 1 }) },
      }),
    }));
    expect(jobUpsert).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        job_type: 'WRITTEN_GRADING',
        dedupe_key: 'written-grading:submission-1:1',
      }),
    }));
  });
});
