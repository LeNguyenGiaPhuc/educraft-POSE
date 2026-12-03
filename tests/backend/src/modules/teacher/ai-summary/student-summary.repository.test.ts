import { beforeEach, expect, it, vi } from 'vitest';
import { prisma } from '../../../../../../backend/src/lib/prisma.js';
import { env } from '../../../../../../backend/src/config/env.js';
import { studentSummaryRepository } from '../../../../../../backend/src/modules/teacher/ai-summary/student-summary.repository.js';

const retryJob = vi.hoisted(() => vi.fn());
vi.mock('../../../../../../backend/src/modules/automation/automation-job.repository.js', () => ({ retryFailedJob: retryJob }));
beforeEach(() => { vi.restoreAllMocks(); retryJob.mockReset(); });

function transactionFixture() {
  const subject = {
    id: 'cs', teacher_id: 'teacher', classroom_id: 'class', subject_id: 'subject',
    classroom: { id: 'class', name: 'Demo', status: 'ACTIVE', academic_year: env.CURRENT_ACADEMIC_YEAR, grade_level: 11 },
    subject: { name: 'History' }, teacher: { status: 'ACTIVE' },
  };
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([]),
    classroomSubject: { findUnique: vi.fn().mockResolvedValue(subject) },
    classroomEnrollment: { findFirst: vi.fn().mockResolvedValue({ id: 'enrollment' }) },
    studentSubjectAISummary: {
      findUnique: vi.fn().mockResolvedValue({ id: 'summary', status: 'FAILED', requested_version: 3 }),
      update: vi.fn(),
    },
  };
  vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback(tx));
  return { tx, subject };
}

it.each(['archived', 'old-year', 'reassigned', 'outsider'])('rejects retry before touching the queue when scope changed: %s', async (invalid) => {
  const { tx, subject } = transactionFixture();
  if (invalid === 'archived') subject.classroom.status = 'ARCHIVED';
  if (invalid === 'old-year') subject.classroom.academic_year = '2020-2021';
  if (invalid === 'reassigned') subject.teacher_id = 'new-teacher';
  if (invalid === 'outsider') tx.classroomEnrollment.findFirst.mockResolvedValue(null);
  await expect(studentSummaryRepository.retryFailed('student', 'cs', new Date(), 'teacher')).rejects.toThrow();
  expect(tx.$queryRaw).toHaveBeenCalledTimes(2);
  expect(retryJob).not.toHaveBeenCalled();
  expect(tx.studentSubjectAISummary.update).not.toHaveBeenCalled();
});

it('retries only a failed summary after locking and rechecking current assignment', async () => {
  const { tx } = transactionFixture();
  const now = new Date();
  retryJob.mockResolvedValue(true);
  await expect(studentSummaryRepository.retryFailed('student', 'cs', now, 'teacher')).resolves.toEqual({ status: 'PENDING', requestedVersion: 3 });
  expect(retryJob).toHaveBeenCalledWith(tx, 'student-ai-summary:student:cs:v3', now);
  expect(tx.classroomEnrollment.findFirst).toHaveBeenCalledWith({ where: { student_id: 'student', classroom_id: 'class' }, select: { id: true } });
  tx.studentSubjectAISummary.findUnique.mockResolvedValue({ id: 'summary', status: 'READY', requested_version: 3 });
  retryJob.mockClear();
  await studentSummaryRepository.retryFailed('student', 'cs', now, 'teacher');
  expect(retryJob).not.toHaveBeenCalled();
});
