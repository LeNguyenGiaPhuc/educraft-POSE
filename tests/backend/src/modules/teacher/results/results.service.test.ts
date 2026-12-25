import { prisma } from '../../../../../../backend/src/lib/prisma.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestError, NotFoundError } from '../../../../../../backend/src/shared/errors/app-error.js';
import * as teacherSubjectPolicy from '../../../../../../backend/src/modules/teacher/access/teacher-subject.policy.js';
import { resultsRepository } from '../../../../../../backend/src/modules/teacher/results/results.repository.js';
import { resultsAnalyticsRepository } from '../../../../../../backend/src/modules/teacher/results/results-analytics.repository.js';
import { resultsService } from '../../../../../../backend/src/modules/teacher/results/results.service.js';
import { studentSummaryRepository } from '../../../../../../backend/src/modules/teacher/ai-summary/student-summary.repository.js';

describe('ResultsService', () => {
  const context = {
    classroomSubjectId: 'cs-1',
    classroomId: 'class-1',
    classroomName: '11A1',
    classroomStatus: 'ACTIVE' as const,
    academicYear: '2026-2027',
    gradeLevel: 11,
    subjectId: 'subject-1',
    subjectName: 'Lịch sử',
    teacherId: 'teacher-1',
  };

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it.each(['ARCHIVED', 'OLD_YEAR'])('rejects summary reads and retries outside the current scope: %s', async (scope) => {
    vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubject').mockResolvedValue({
      ...context, classroomStatus: scope === 'ARCHIVED' ? 'ARCHIVED' : 'ACTIVE',
      academicYear: scope === 'OLD_YEAR' ? '2025-2026' : context.academicYear,
    });
    vi.spyOn(resultsAnalyticsRepository, 'findStudentInClassroom').mockResolvedValue({ student: { id: 's' } } as never);
    const read = vi.spyOn(studentSummaryRepository, 'find').mockResolvedValue(null);
    const retry = vi.spyOn(studentSummaryRepository, 'retryFailed').mockResolvedValue({ status: 'PENDING', requestedVersion: 1 });
    await expect(resultsService.getStudentAiSummary('t', 'cs', 's')).rejects.toThrow();
    await expect(resultsService.retryStudentAiSummary('t', 'cs', 's')).rejects.toThrow();
    expect(read).not.toHaveBeenCalled();
    expect(retry).not.toHaveBeenCalled();
  });

  it('counts current AI feedback once and separates failed and pending work', async () => {
    vi.spyOn(prisma.classroomEnrollment, 'count').mockResolvedValue(3);
    vi.spyOn(prisma.exerciseActivity, 'findMany').mockResolvedValue([]);
    vi.spyOn(prisma.exerciseSubmission, 'findMany').mockResolvedValue([]);
    vi.spyOn(prisma.notebookCheckActivity, 'count').mockResolvedValue(1);
    vi.spyOn(prisma.notebookCheckPeriod, 'count').mockResolvedValue(1);
    const row = {
      status: 'CURRENT', processing_status: 'PROCESSED', analysis_version: 3, assessment: null,
      period: { activity: { criteria: [{ id: 'a', content: 'Heading' }] } },
      aiDraft: { analysis_version: 3, generated_at: new Date(),
        suggestions: [{ criterionId: 'a', status: 'NEEDS_SUPPLEMENTATION' }] },
    };
    vi.spyOn(prisma.notebookSubmission, 'findMany').mockResolvedValue([
      row, { ...row, processing_status: 'FAILED' }, { ...row, analysis_version: 4 },
    ] as never);
    const { notebook } = await resultsAnalyticsRepository.findStatistics('class-1', 'cs-1', {});
    expect(notebook).toMatchObject({
      completedSubmissions: 1, failedSubmissions: 1, pendingSubmissions: 1,
      criteria: [{ criterionId: 'a', needsSupplementation: 1 }],
    });
  });

  it('returns statistics in the assigned subject scope', async () => {
    vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubject').mockResolvedValue(context);
    vi.spyOn(resultsAnalyticsRepository, 'findStatistics').mockResolvedValue({
      studentCount: 2,
      exercise: {
        activityCount: 1,
        expectedSubmissions: 2,
        submittedSubmissions: 1,
        gradedSubmissions: 1,
        pendingSubmissions: 0,
        failedSubmissions: 0,
        averageScore: 8,
        submissionRate: 0.5,
        quality: {
          gradedCount: 1,
          averagePercent: 80,
          bands: { under50: 0, from50To79: 0, from80: 1 },
          recentActivities: [],
          lowestActivity: null,
          trendDeltaPercent: null,
        },
      },
      notebook: {
        activityCount: 0,
        periodCount: 0,
        expectedSubmissions: 0,
        submittedSubmissions: 0,
        completedSubmissions: 0,
        failedSubmissions: 0,
        pendingSubmissions: 0,
        submissionRate: null,
        completionRate: null,
        criteria: [],
      },
    });

    const result = await resultsService.getStatistics('teacher-1', 'cs-1', {});

    expect(result.classroomSubject.id).toBe('cs-1');
    expect(result.studentCount).toBe(2);
    expect(result.exercise.quality.averagePercent).toBe(80);
    expect(resultsAnalyticsRepository.findStatistics).toHaveBeenCalledWith('class-1', 'cs-1', {});
  });

  it('rejects a foreign statistics activity before loading aggregate data', async () => {
    vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubject').mockResolvedValue(context);
    vi.spyOn(resultsAnalyticsRepository, 'findStatisticsActivityScope').mockResolvedValue(null);
    const statisticsSpy = vi.spyOn(resultsAnalyticsRepository, 'findStatistics');

    await expect(
      resultsService.getStatistics('teacher-1', 'cs-1', { activityId: 'foreign-activity' })
    ).rejects.toThrow(NotFoundError);

    expect(statisticsSpy).not.toHaveBeenCalled();
  });

  it('rejects a period filter for an exercise activity', async () => {
    vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubject').mockResolvedValue(context);
    vi.spyOn(resultsAnalyticsRepository, 'findStatisticsActivityScope').mockResolvedValue({
      id: 'exercise-1',
      kind: 'EXERCISE',
      status: 'PUBLISHED',
      periodIds: [],
    });

    await expect(
      resultsService.getStatistics('teacher-1', 'cs-1', {
        activityId: 'exercise-1',
        periodId: 'period-1',
      })
    ).rejects.toThrow(BadRequestError);
  });

  it('rejects a period that does not belong to the selected notebook activity', async () => {
    vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubject').mockResolvedValue(context);
    vi.spyOn(resultsAnalyticsRepository, 'findStatisticsActivityScope').mockResolvedValue({
      id: 'notebook-1',
      kind: 'NOTEBOOK_CHECK',
      status: 'PUBLISHED',
      periodIds: ['period-1'],
    });

    await expect(
      resultsService.getStatistics('teacher-1', 'cs-1', {
        activityId: 'notebook-1',
        periodId: 'period-2',
      })
    ).rejects.toThrow(NotFoundError);
  });

  it('groups assigned progress by lesson and keeps difficulty state', async () => {
    vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubject').mockResolvedValue(context);
    vi.spyOn(resultsAnalyticsRepository, 'findStudentInClassroom').mockResolvedValue({
      student: {
        id: 'student-1',
        username: 'student',
        full_name: 'Nguyễn Văn A',
        status: 'ACTIVE',
      },
    } as any);
    vi.spyOn(resultsAnalyticsRepository, 'findProgress').mockResolvedValue({
      scoreResults: [
        {
          id: 'score-1',
          lesson_id: 'lesson-1',
          exercise_submission_id: 'submission-1',
          earned_points: 4,
          max_points: 10,
          occurred_at: new Date('2026-11-15T08:00:00Z'),
          graded_at: new Date('2026-11-15T08:10:00Z'),
          lesson: { id: 'lesson-1', title: 'Bài 1' },
        },
      ],
      lessonProgress: [
        {
          lesson_id: 'lesson-1',
          has_difficulty: true,
          last_result_id: 'score-1',
          updated_at: new Date('2026-11-15T08:10:00Z'),
        },
      ],
    } as any);

    const result = await resultsService.getStudentProgress('teacher-1', 'cs-1', 'student-1');

    expect(result.lessons).toHaveLength(1);
    expect(result.lessons[0].hasDifficulty).toBe(true);
    expect(result.lessons[0].results[0].percentage).toBe(40);
  });

  it('does not expose prompt topics for an archived class', async () => {
    vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubject').mockResolvedValue({
      ...context,
      classroomStatus: 'ARCHIVED',
    });
    vi.spyOn(resultsAnalyticsRepository, 'findPromptTopics');

    await expect(resultsService.getPromptTopics('teacher-1', 'cs-1', {})).rejects.toThrow(
      BadRequestError
    );
    expect(resultsAnalyticsRepository.findPromptTopics).not.toHaveBeenCalled();
  });

  it('does not expose prompt topics for an active class from an old academic year', async () => {
    vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubject').mockResolvedValue({
      ...context,
      academicYear: '2025-2026',
    });
    vi.spyOn(resultsAnalyticsRepository, 'findPromptTopics');

    await expect(resultsService.getPromptTopics('teacher-1', 'cs-1', {})).rejects.toThrow(
      NotFoundError
    );
    expect(resultsAnalyticsRepository.findPromptTopics).not.toHaveBeenCalled();
  });

  it('rejects a student outside the assigned classroom', async () => {
    vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubject').mockResolvedValue(context);
    vi.spyOn(resultsAnalyticsRepository, 'findStudentInClassroom').mockResolvedValue(null);
    vi.spyOn(resultsAnalyticsRepository, 'findProgress');

    await expect(
      resultsService.getStudentProgress('teacher-1', 'cs-1', 'student-outside')
    ).rejects.toThrow(NotFoundError);
    expect(resultsAnalyticsRepository.findProgress).not.toHaveBeenCalled();
  });

  it('returns only the rolling summary for a student in the assigned classroom', async () => {
    vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubject').mockResolvedValue(context);
    vi.spyOn(resultsAnalyticsRepository, 'findStudentInClassroom').mockResolvedValue({
      student: { id: 'student-1', username: 'student', full_name: 'Nguyễn Văn A', status: 'ACTIVE' },
    } as any);
    vi.spyOn(studentSummaryRepository, 'find').mockResolvedValue({
      status: 'READY', summary: 'Học sinh quan tâm các mốc nhà Lý.',
      topics: [{ label: 'Nhà Lý', count: 2 }],
      learning_signals: ['Cần củng cố trình tự thời gian.'], prompt_count: 2,
      requested_version: 2, processed_version: 2,
      generated_at: new Date('2026-11-29T12:00:00.000Z'),
    } as never);

    await expect(resultsService.getStudentAiSummary('teacher-1', 'cs-1', 'student-1'))
      .resolves.toMatchObject({ status: 'READY', promptCount: 2, topics: [{ label: 'Nhà Lý', count: 2 }] });
    expect(studentSummaryRepository.find).toHaveBeenCalledWith('student-1', 'cs-1');
  });

  it('retries only a failed summary after assigned-subject authorization', async () => {
    vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubject').mockResolvedValue(context);
    vi.spyOn(resultsAnalyticsRepository, 'findStudentInClassroom').mockResolvedValue({ student: { id: 'student-1' } } as any);
    const retry = vi.spyOn(studentSummaryRepository, 'retryFailed').mockResolvedValue({
      status: 'PENDING', requestedVersion: 3,
    });

    await expect(resultsService.retryStudentAiSummary('teacher-1', 'cs-1', 'student-1'))
      .resolves.toEqual({ status: 'PENDING', requestedVersion: 3 });
    expect(retry).toHaveBeenCalledWith('student-1', 'cs-1', expect.any(Date), 'teacher-1');
  });

  it('uses the current-class roster when an activity is selected', async () => {
    vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubject').mockResolvedValue(context);
    const roster = vi.spyOn(resultsRepository as any, 'findSubmissionRoster').mockResolvedValue({
      items: [
        {
          id: 'roster:activity-1:student-1',
          submissionId: null,
          kind: 'EXERCISE',
          activityId: 'activity-1',
          activityTitle: 'Ôn tập chương 1',
          student: { id: 'student-1', username: 'student-1', fullName: 'Nguyễn Văn A' },
          submittedAt: null,
          status: 'MISSING',
          score: null,
          gradedAt: null,
          isCurrentMember: true,
        },
      ],
      total: 1,
    });

    const result = await resultsService.listSubmissions('teacher-1', 'cs-1', {
      activityId: 'activity-1',
      page: 1,
      pageSize: 20,
    });

    expect(result.items[0].status).toBe('MISSING');
    expect(roster).toHaveBeenCalledWith('cs-1', expect.objectContaining({ activityId: 'activity-1' }));
  });

  it('requires a notebook period when a notebook activity is selected', async () => {
    vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubject').mockResolvedValue(context);
    vi.spyOn(resultsRepository as any, 'findSubmissionRoster').mockResolvedValue({ items: [], total: 0 });

    await expect(
      resultsService.listSubmissions('teacher-1', 'cs-1', {
        activityId: 'activity-1',
        kind: 'NOTEBOOK_CHECK',
        page: 1,
        pageSize: 20,
      })
    ).rejects.toThrow(BadRequestError);
  });
});
