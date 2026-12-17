import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../../../../backend/src/app.js';
import { sessionService } from '../../../../backend/src/modules/auth/session.service.js';
import { writtenGradingService } from '../../../../backend/src/modules/teacher/written-grading/written-grading.service.js';

describe('Teacher Written Grading API (E2E)', () => {
  const app = createApp();
  const submissionId = '44444444-4444-4444-8444-444444444444';
  const answerId = '55555555-5555-4555-8555-555555555555';
  const teacher = {
    id: 't1111111-1111-4111-8111-111111111111',
    username: 'teacher',
    fullName: 'Giáo viên',
    role: 'TEACHER' as const,
    status: 'ACTIVE' as const,
    contact: null,
    mustChangePassword: false,
    sessionId: 'teacher-session',
  };
  const student = { ...teacher, id: 's1111111-1111-4111-8111-111111111111', role: 'STUDENT' as const };

  beforeEach(() => vi.restoreAllMocks());

  it('protects written review routes by authentication and Teacher role', async () => {
    const unauthenticated = await request(app).get(
      `/api/v1/teacher/exercise-submissions/${submissionId}/review`
    );
    expect(unauthenticated.status).toBe(401);

    vi.spyOn(sessionService, 'resolveSession').mockResolvedValue(student);
    const forbidden = await request(app)
      .get(`/api/v1/teacher/exercise-submissions/${submissionId}/review`)
      .set('Cookie', ['educraft_session=student-session']);
    expect(forbidden.status).toBe(403);
  });

  it('returns the authorized Teacher review projection', async () => {
    vi.spyOn(sessionService, 'resolveSession').mockResolvedValue(teacher);
    vi.spyOn(writtenGradingService, 'getReview').mockResolvedValue({
      id: submissionId,
      grading_status: 'PENDING',
      aiDraft: { status: 'PROCESSED', suggestions: [] },
    } as never);

    const response = await request(app)
      .get(`/api/v1/teacher/exercise-submissions/${submissionId}/review`)
      .set('Cookie', ['educraft_session=teacher-session']);

    expect(response.status).toBe(200);
    expect(response.body.data.aiDraft.status).toBe('PROCESSED');
    expect(writtenGradingService.getReview).toHaveBeenCalledWith(teacher.id, submissionId);
  });

  it('requeues only through the failed-analysis retry endpoint', async () => {
    vi.spyOn(sessionService, 'resolveSession').mockResolvedValue(teacher);
    vi.spyOn(writtenGradingService, 'retry').mockResolvedValue({
      status: 'PENDING', gradingVersion: 2,
    });

    const response = await request(app)
      .post(`/api/v1/teacher/exercise-submissions/${submissionId}/analysis/retry`)
      .set('Cookie', ['educraft_session=teacher-session']);

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({ status: 'PENDING', gradingVersion: 2 });
  });

  it('validates and forwards editable official results for finalization', async () => {
    vi.spyOn(sessionService, 'resolveSession').mockResolvedValue(teacher);
    vi.spyOn(writtenGradingService, 'finalize').mockResolvedValue({
      id: submissionId, grading_status: 'GRADED', total_score: 3,
    } as never);
    const body = {
      answers: [{ answerId, earnedPoints: 3, feedback: 'Đúng trọng tâm' }],
      teacherComment: 'Đã kiểm tra',
    };

    const response = await request(app)
      .post(`/api/v1/teacher/exercise-submissions/${submissionId}/finalize`)
      .set('Cookie', ['educraft_session=teacher-session'])
      .send(body);

    expect(response.status).toBe(200);
    expect(response.body.data.total_score).toBe(3);
    expect(writtenGradingService.finalize).toHaveBeenCalledWith(teacher.id, submissionId, body);

    const invalid = await request(app)
      .post(`/api/v1/teacher/exercise-submissions/${submissionId}/finalize`)
      .set('Cookie', ['educraft_session=teacher-session'])
      .send({ answers: [{ answerId, earnedPoints: -1, feedback: '' }] });
    expect(invalid.status).toBe(400);
    expect(writtenGradingService.finalize).toHaveBeenCalledTimes(1);
  });
});
