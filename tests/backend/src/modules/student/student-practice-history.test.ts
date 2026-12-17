import { afterEach, expect, it, vi } from 'vitest';
import { prisma } from '../../../../../backend/src/lib/prisma.js';
import { studentPracticeService, practiceHistoryQuerySchema } from '../../../../../backend/src/modules/student/student-practice.service.js';
import { selfPracticeWrittenGradingRepository } from '../../../../../backend/src/modules/student/self-practice-written-grading.repository.js';

afterEach(() => vi.restoreAllMocks());
const now = new Date('2026-12-01T10:00:00Z');
const subject = { id: 'cs', classroom_id: 'current', classroom: { id: 'current', name: '11A', status: 'ACTIVE', academic_year: '2026-2027', enrollments: [{ id: 'e' }] }, subject: { name: 'History' } };
function historyRow(id: string, type = 'QUIZ') {
  return { id, submitted_at: now, completed_at: now, status: 'GRADED', exercise_type: type, difficulty: 'BASIC', question_count: 1, total_score: 3, classroom_subject_id: 'cs', classroomSubject: subject, lessons: [{ lesson: { id: 'l', title: 'Lesson' } }], questions: [{ max_points: 5 }] };
}
function memberships(current = true) {
  vi.spyOn(prisma.classroomEnrollment, 'findMany').mockResolvedValue([
    ...(current ? [{ classroom_id: 'current', left_at: null, classroom: { status: 'ACTIVE' } }] : []),
    { classroom_id: 'former', left_at: now, classroom: { status: 'ACTIVE' } },
    { classroom_id: 'archived', left_at: null, classroom: { status: 'ARCHIVED' } },
  ] as never);
}
it.each(['current', 'history'] as const)('lists only the owner submitted work in %s scope before pagination', async (scope) => {
  memberships();
  const query = vi.spyOn(prisma.selfPracticeSession, 'findMany').mockResolvedValue([historyRow('b'), historyRow('a')] as never);
  const page = await studentPracticeService.listPracticeSessions('owner', { scope, exerciseType: 'QUIZ', subjectId: 'cs', limit: 1 });
  expect(page.items).toHaveLength(1);
  expect(page.items[0]).toMatchObject({ id: 'b', exerciseType: 'QUIZ', totalScore: 3, maxPoints: 5 });
  expect(page.nextCursor).toBeTruthy();
  expect(JSON.stringify(page)).not.toMatch(/answer_key|marking_criteria|storage_key/);
  expect(query).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ student_id: 'owner', submitted_at: { not: null }, exercise_type: 'QUIZ', classroom_subject_id: 'cs', classroomSubject: { classroom_id: { in: scope === 'current' ? ['current'] : ['former', 'archived'] } } }),
    orderBy: [{ submitted_at: 'desc' }, { id: 'desc' }], take: 2,
  }));
});
it('returns no current history without a current class but permits historical scope', async () => {
  memberships(false);
  const query = vi.spyOn(prisma.selfPracticeSession, 'findMany').mockResolvedValue([]);
  await expect(studentPracticeService.listPracticeSessions('owner', { scope: 'current', limit: 20 })).resolves.toEqual({ items: [], nextCursor: null });
  expect(query).not.toHaveBeenCalled();
  await studentPracticeService.listPracticeSessions('owner', { scope: 'history', limit: 20 });
  expect(query).toHaveBeenCalledOnce();
});
it('validates filters/cursor and retains stable cursor pagination', async () => {
  for (const input of [{ before: 'bad' }, { limit: 51 }, { subjectId: 'bad' }, { exerciseType: 'ESSAY' }]) expect(practiceHistoryQuerySchema.safeParse(input).success).toBe(false);
  memberships();
  const query = vi.spyOn(prisma.selfPracticeSession, 'findMany').mockResolvedValue([]);
  const input = { scope: 'current' as const, limit: 20, before: { submittedAt: now.toISOString(), id: 'b' } };
  await studentPracticeService.listPracticeSessions('owner', input);
  expect(JSON.stringify(query.mock.calls[0])).toContain('"lt":"b"');
});
it('reviews a graded quiz using saved answers and reveals its key only after submission', async () => {
  const read = vi.spyOn(prisma.selfPracticeSession, 'findFirst').mockResolvedValue({ ...historyRow('s'), answers: [{ question_id: 'q', answer: 'A', earned_points: 0, explanation: 'B is correct', grading_status: 'GRADED', citations: [] }], questions: [{ id: 'q', prompt: 'Q', max_points: 5, options: ['A', 'B'], answer_key: 'B', lesson: { id: 'l', title: 'L' } }] } as never);
  const result = await studentPracticeService.getPracticeSession('owner', 's');
  expect(result.questions[0]).toMatchObject({ answer: 'A', correctAnswer: 'B', earnedPoints: 0 });
  expect(read).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 's', student_id: 'owner', submitted_at: { not: null } } }));
  read.mockResolvedValue({ ...historyRow('unsubmitted'), submitted_at: null, questions: [], answers: [] } as never);
  await expect(studentPracticeService.getPracticeSession('owner', 'unsubmitted')).rejects.toMatchObject({ statusCode: 404 });
  read.mockResolvedValue(null);
  await expect(studentPracticeService.getPracticeSession('other', 's')).rejects.toMatchObject({ statusCode: 404 });
});
it('does not fabricate scores/quiz keys or allow retry for historical failed written work', async () => {
  vi.spyOn(prisma.selfPracticeSession, 'findFirst').mockResolvedValue({ ...historyRow('s', 'WRITTEN'), status: 'FAILED', total_score: null, answers: [], questions: [], classroomSubject: { ...subject, classroom: { ...subject.classroom, enrollments: [] } } } as never);
  await expect(studentPracticeService.getPracticeSession('owner', 's')).resolves.toMatchObject({ totalScore: null, canRetry: false });
  const tx = { $queryRaw: vi.fn(), selfPracticeSession: { findFirst: vi.fn().mockResolvedValue({ id: 's', status: 'FAILED', exercise_type: 'WRITTEN', submitted_at: now, classroom_subject_id: 'cs' }), updateMany: vi.fn() }, classroomEnrollment: { findFirst: vi.fn().mockResolvedValue(null) }, automationJob: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) } };
  vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback(tx));
  await expect(selfPracticeWrittenGradingRepository.retryFailed('owner', 's', now)).rejects.toMatchObject({ statusCode: 403 });
  expect(tx.automationJob.updateMany).not.toHaveBeenCalled();
});

it('still retries a current failed written session once without changing saved answers', async () => {
  const tx = {
    $queryRaw: vi.fn(),
    selfPracticeSession: { findFirst: vi.fn().mockResolvedValue({ id: 's', status: 'FAILED', exercise_type: 'WRITTEN', submitted_at: now, classroom_subject_id: 'cs' }), update: vi.fn() },
    classroomEnrollment: { findFirst: vi.fn().mockResolvedValue({ id: 'e' }) },
    automationJob: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    studentAnswer: { updateMany: vi.fn() }, answerCitation: { deleteMany: vi.fn() },
  };
  vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback(tx));
  await expect(selfPracticeWrittenGradingRepository.retryFailed('owner', 's', now)).resolves.toEqual({ id: 's', status: 'PENDING' });
  expect(tx.automationJob.updateMany).toHaveBeenCalledOnce();
  const answerWrite = tx.studentAnswer.updateMany.mock.calls[0][0];
  expect(answerWrite.data).not.toHaveProperty('answer');
});

it('never exposes a stored quiz key while grading is incomplete', async () => {
  vi.spyOn(prisma.selfPracticeSession, 'findFirst').mockResolvedValue({ ...historyRow('s'), status: 'PENDING', total_score: null, answers: [], questions: [{ id: 'q', prompt: 'Q', options: ['A', 'B'], answer_key: 'B', max_points: 5, lesson: { id: 'l', title: 'L' } }] } as never);
  const view = await studentPracticeService.getPracticeSession('owner', 's');
  expect(view.questions[0].correctAnswer).toBeNull();
  expect(JSON.stringify(view)).not.toContain('answer_key');
});
