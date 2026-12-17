import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../../../../backend/src/app.js';
import { sessionService } from '../../../../backend/src/modules/auth/session.service.js';
import { studentService } from '../../../../backend/src/modules/student/student.service.js';
import { studentCalendarService } from '../../../../backend/src/modules/student/student-calendar.service.js';
import { studentPracticeService } from '../../../../backend/src/modules/student/student-practice.service.js';
import { studentNotebookService } from '../../../../backend/src/modules/student/student-notebook.service.js';
import { studentSourceService } from '../../../../backend/src/modules/student/student-source.service.js';
import { studentChatService } from '../../../../backend/src/modules/student/student-chat.service.js';

describe('Student API (E2E)', () => {
  const app = createApp();
  const student = {
    id: 'student-uuid',
    username: 'student@demo.educraft',
    fullName: 'Học sinh mẫu',
    role: 'STUDENT' as const,
    status: 'ACTIVE' as const,
    contact: null,
    mustChangePassword: false,
    sessionId: 'student-session',
  };
  const teacher = {
    ...student,
    id: 'teacher-uuid',
    role: 'TEACHER' as const,
  };
  const activityId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const questionId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const subjectId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const lessonId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const materialId = '11111111-1111-4111-8111-111111111111';
  const conversationId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const notificationId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
  const submissionId = '99999999-9999-4999-8999-999999999999';

  beforeEach(() => vi.restoreAllMocks());

  it('rejects unauthenticated requests', async () => {
    const response = await request(app).get('/api/v1/student/workspace');
    expect(response.status).toBe(401);
  });

  it('rejects authenticated non-student roles', async () => {
    vi.spyOn(sessionService, 'resolveSession').mockResolvedValue(teacher);
    const response = await request(app)
      .get('/api/v1/student/workspace')
      .set('Cookie', ['educraft_session=mock_cookie']);
    expect(response.status).toBe(403);
  });

  it('limits lesson summaries to Students', async () => {
    vi.spyOn(sessionService, 'resolveSession').mockResolvedValue(teacher);
    const response = await request(app)
      .post(`/api/v1/student/lessons/${lessonId}/summary`)
      .set('Cookie', ['educraft_session=mock_cookie']);
    expect(response.status).toBe(403);
  });

  it('limits original material downloads to Students', async () => {
    vi.spyOn(sessionService, 'resolveSession').mockResolvedValue(teacher);
    const response = await request(app)
      .get(`/api/v1/student/lessons/${lessonId}/materials/${materialId}/download`)
      .set('Cookie', ['educraft_session=mock_cookie']);
    expect(response.status).toBe(403);
  });

  it.each(['', '/download'])('protects source endpoints from Teacher access: %s', async (suffix) => {
    vi.spyOn(sessionService, 'resolveSession').mockResolvedValue(teacher);
    const response = await request(app).get(`/api/v1/student/sources/${questionId}${suffix}`).set('Cookie', ['educraft_session=mock_cookie']);
    expect(response.status).toBe(403);
  });

  describe('authenticated as STUDENT', () => {
    beforeEach(() => {
      vi.spyOn(sessionService, 'resolveSession').mockResolvedValue(student);
    });

    it('validates source identifiers before calling the resolver', async () => {
      const read = vi.spyOn(studentSourceService, 'readSource');
      const response = await request(app).get('/api/v1/student/sources/invalid').set('Cookie', ['educraft_session=mock_cookie']);
      expect(response.status).toBe(400);
      expect(read).not.toHaveBeenCalled();
    });

    it('downloads the exact cited version as a private Vietnamese attachment', async () => {
      const download = vi.spyOn(studentSourceService, 'downloadSource').mockResolvedValue({
        buffer: Buffer.from('V1 evidence'), fileName: 'Đại Việt.pdf', mimeType: 'application/pdf',
      });
      const response = await request(app).get(`/api/v1/student/sources/${questionId}/download`).set('Cookie', ['educraft_session=mock_cookie']);
      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toContain('application/pdf');
      expect(response.headers['content-disposition']).toContain(encodeURIComponent('Đại Việt.pdf'));
      expect(response.headers['cache-control']).toBe('private, no-store');
      expect(response.body.toString()).toBe('V1 evidence');
      expect(download).toHaveBeenCalledWith(student.id, questionId);
    });

    it('lists submitted practice for the authenticated student with validated filters', async () => {
      const list = vi.spyOn(studentPracticeService, 'listPracticeSessions').mockResolvedValue({ items: [], nextCursor: null });
      const response = await request(app).get('/api/v1/student/practice-sessions?scope=history&exerciseType=WRITTEN').set('Cookie', ['educraft_session=mock_cookie']);
      expect(response.status).toBe(200);
      expect(list).toHaveBeenCalledWith(student.id, expect.objectContaining({ scope: 'history', exerciseType: 'WRITTEN', limit: 20 }));
      list.mockClear();
      const invalid = await request(app).get('/api/v1/student/practice-sessions?before=invalid').set('Cookie', ['educraft_session=mock_cookie']);
      expect(invalid.status).toBe(400);
      expect(list).not.toHaveBeenCalled();
    });

    it('sends a private attachment with its Vietnamese filename', async () => {
      vi.spyOn(studentService, 'downloadMaterial').mockResolvedValue({
        buffer: Buffer.from('original file'), fileName: 'Đại Việt.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      const response = await request(app)
        .get(`/api/v1/student/lessons/${lessonId}/materials/${materialId}/download`)
        .set('Cookie', ['educraft_session=mock_cookie']);
      expect(response.status).toBe(200);
      expect(response.headers['content-disposition']).toContain('attachment; filename*=UTF-8');
      expect(response.headers['cache-control']).toBe('private, no-store');
      expect(Number(response.headers['content-length'])).toBe(Buffer.byteLength('original file'));
    });

    it('returns the authenticated student workspace from the backend service', async () => {
      const workspace = {
        student: { id: student.id, username: student.username, name: student.fullName },
        current: null,
        history: [],
      };
      const service = vi.spyOn(studentService, 'getWorkspace').mockResolvedValue(workspace);

      const response = await request(app)
        .get('/api/v1/student/workspace')
        .set('Cookie', ['educraft_session=mock_cookie']);

      expect(response.status).toBe(200);
      expect(response.body.data).toEqual(workspace);
      expect(service).toHaveBeenCalledWith(student.id);
    });

    it('returns compact notifications and unread count for the authenticated Student', async () => {
      const result = {
        items: [{
          id: notificationId, title: 'Sắp hết hạn', body: 'Còn 24 giờ.',
          createdAt: '2026-11-29T12:00:00.000Z', readAt: null,
          relatedPath: `/student/activities?subject=${subjectId}`,
        }],
        unreadCount: 1,
      };
      const service = vi.spyOn(studentCalendarService, 'listNotifications').mockResolvedValue(result);

      const response = await request(app)
        .get('/api/v1/student/notifications')
        .set('Cookie', ['educraft_session=mock_cookie']);

      expect(response.status).toBe(200);
      expect(response.body.data).toEqual(result);
      expect(service).toHaveBeenCalledWith(student.id, { limit: 20, before: undefined });
    });

    it('returns the merged chat timeline with validated pagination', async () => {
      const service = vi.spyOn(studentChatService, 'getTimeline').mockResolvedValue({
        messages: [], subjects: [], readOnly: true, hasMore: false, nextCursor: null,
      });
      const response = await request(app)
        .get('/api/v1/student/chat?limit=25')
        .set('Cookie', ['educraft_session=mock_cookie']);

      expect(response.status).toBe(200);
      expect(response.body.data.readOnly).toBe(true);
      expect(service).toHaveBeenCalledWith(student.id, { limit: 25, before: undefined });
    });

    it.each([
      '/api/v1/student/chat?limit=0',
      '/api/v1/student/chat?limit=101',
      '/api/v1/student/chat?before=not-a-cursor',
    ])('rejects malformed chat pagination: %s', async (path) => {
      const service = vi.spyOn(studentChatService, 'getTimeline');
      const response = await request(app)
        .get(path)
        .set('Cookie', ['educraft_session=mock_cookie']);

      expect(response.status).toBe(400);
      expect(service).not.toHaveBeenCalled();
    });

    it('sends a global chat turn for the selected current subject', async () => {
      const result = {
        id: 'turn-id',
        status: 'ANSWERED' as const,
        createdAt: '2026-11-29T10:00:00.000Z',
        completedAt: '2026-11-29T10:00:01.000Z',
        message: 'Câu trả lời có nguồn.',
        citations: [],
      };
      const service = vi.spyOn(studentChatService, 'sendTurn').mockResolvedValue(result);

      const response = await request(app)
        .post('/api/v1/student/chat/turns')
        .set('Cookie', ['educraft_session=mock_cookie'])
        .send({ question: 'Nhà Lý được thành lập khi nào?', classroomSubjectId: subjectId });

      expect(response.status).toBe(200);
      expect(response.body.data).toEqual(result);
      expect(service).toHaveBeenCalledWith(student.id, {
        question: 'Nhà Lý được thành lập khi nào?',
        classroomSubjectId: subjectId,
      });
    });

    it.each([
      { question: '', classroomSubjectId: subjectId },
      { question: 'Câu hỏi', classroomSubjectId: 'not-a-uuid' },
    ])('rejects malformed global chat turns: %j', async (payload) => {
      const service = vi.spyOn(studentChatService, 'sendTurn');
      const response = await request(app)
        .post('/api/v1/student/chat/turns')
        .set('Cookie', ['educraft_session=mock_cookie'])
        .send(payload);

      expect(response.status).toBe(400);
      expect(service).not.toHaveBeenCalled();
    });

    it('serves each Student read page through its backend API', async () => {
      const routes = [
        { path: '/activities', service: vi.spyOn(studentService, 'listActivities').mockResolvedValue([]) },
        { path: '/results', service: vi.spyOn(studentService, 'listResults').mockResolvedValue({} as never) },
        { path: '/profile', service: vi.spyOn(studentService, 'getProfile').mockResolvedValue({} as never) },
        { path: '/calendar', service: vi.spyOn(studentCalendarService, 'getCalendar').mockResolvedValue({} as never) },
      ];

      for (const route of routes) {
        const response = await request(app)
          .get(`/api/v1/student${route.path}`)
          .set('Cookie', ['educraft_session=mock_cookie']);
        expect(response.status).toBe(200);
        expect(route.service).toHaveBeenCalledWith(student.id);
      }
    });

    it.each([
      { method: 'get' as const, path: '/conversations' },
      { method: 'post' as const, path: '/conversations' },
      { method: 'post' as const, path: `/conversations/${conversationId}/turns` },
    ])('does not expose the retired conversation API: $method $path', async ({ method, path }) => {
      const response = await request(app)[method](`/api/v1/student${path}`)
        .set('Cookie', ['educraft_session=mock_cookie']);
      expect(response.status).toBe(404);
    });

    it('rejects malformed lesson IDs before accessing student data', async () => {
      const service = vi.spyOn(studentService, 'getLesson');

      const response = await request(app)
        .get('/api/v1/student/lessons/not-a-uuid')
        .set('Cookie', ['educraft_session=mock_cookie']);

      expect(response.status).toBe(400);
      expect(service).not.toHaveBeenCalled();
    });

    it('returns a sourced lesson summary for a valid Student request', async () => {
      const result = { summary: 'Nhà Lý dời đô.', sources: [{ segmentId: 'segment-1', materialName: 'Đại Việt.docx', position: 'Trang 1', excerpt: 'Nhà Lý dời đô về Thăng Long.' }] };
      const service = vi.spyOn(studentService, 'summarizeLesson').mockResolvedValue(result);
      const response = await request(app)
        .post(`/api/v1/student/lessons/${lessonId}/summary`)
        .set('Cookie', ['educraft_session=mock_cookie']);

      expect(response.status).toBe(200);
      expect(response.body.data).toEqual(result);
      expect(service).toHaveBeenCalledWith(student.id, lessonId);
    });

    it('rejects malformed summary lesson IDs', async () => {
      const service = vi.spyOn(studentService, 'summarizeLesson');
      const response = await request(app)
        .post('/api/v1/student/lessons/not-a-uuid/summary')
        .set('Cookie', ['educraft_session=mock_cookie']);
      expect(response.status).toBe(400);
      expect(service).not.toHaveBeenCalled();
    });

    it('rejects practice sessions without lessons', async () => {
      const service = vi.spyOn(studentPracticeService, 'createPracticeSession');

      const response = await request(app)
        .post('/api/v1/student/practice-sessions')
        .set('Cookie', ['educraft_session=mock_cookie'])
        .send({
          classroomSubjectId: subjectId,
          lessonIds: [],
          exerciseType: 'QUIZ',
          difficulty: 'BASIC',
          questionCount: 5,
        });

      expect(response.status).toBe(400);
      expect(service).not.toHaveBeenCalled();
    });

    it('sends exercise submissions to the backend with the authenticated student ID', async () => {
      const submission = { id: 'submission-id', submittedAt: new Date().toISOString(), gradingStatus: 'PENDING' };
      const service = vi.spyOn(studentService, 'submitExercise').mockResolvedValue(submission as never);

      const response = await request(app)
        .post(`/api/v1/student/activities/${activityId}/submissions`)
        .set('Cookie', ['educraft_session=mock_cookie'])
        .send({ answers: [{ questionId, answer: 'Câu trả lời' }] });

      expect(response.status).toBe(200);
      expect(response.body.data).toEqual(submission);
      expect(service).toHaveBeenCalledWith(student.id, activityId, {
        answers: [{ questionId, answer: 'Câu trả lời' }],
      });
    });

    it('creates a practice session with validated Student input', async () => {
      const service = vi.spyOn(studentPracticeService, 'createPracticeSession').mockResolvedValue({ id: 'practice-id' } as never);
      const input = {
        classroomSubjectId: subjectId,
        lessonIds: [lessonId],
        exerciseType: 'QUIZ',
        difficulty: 'BASIC',
        questionCount: 5,
      };

      const response = await request(app)
        .post('/api/v1/student/practice-sessions')
        .set('Cookie', ['educraft_session=mock_cookie'])
        .send(input);

      expect(response.status).toBe(200);
      expect(service).toHaveBeenCalledWith(student.id, input);
    });

    it('stores notebook files only after rejecting unsupported upload formats', async () => {
      const service = vi.spyOn(studentNotebookService, 'saveNotebookImages');

      const response = await request(app)
        .post(`/api/v1/student/activities/${activityId}/notebook-submissions`)
        .set('Cookie', ['educraft_session=mock_cookie'])
        .field('mode', 'replace')
        .attach('images', Buffer.from('not an image'), {
          filename: 'notes.txt',
          contentType: 'text/plain',
        });

      expect(response.status).toBe(400);
      expect(service).not.toHaveBeenCalled();
    });

    it('returns private notebook image bytes through the authenticated file route', async () => {
      const bytes = Buffer.from('private-image');
      vi.spyOn(studentNotebookService, 'getNotebookFile').mockResolvedValue({ buffer: bytes, mimeType: 'image/png' });

      const response = await request(app)
        .get(`/api/v1/student/notebook-submissions/${submissionId}/files/${questionId}`)
        .set('Cookie', ['educraft_session=mock_cookie']);

      expect(response.status).toBe(200);
      expect(response.headers['cache-control']).toBe('private, no-store');
      expect(response.body).toEqual(bytes);
    });

    it('updates a notification read state for the authenticated student', async () => {
      const service = vi.spyOn(studentCalendarService, 'markNotificationRead').mockResolvedValue({ id: notificationId, read: true } as never);

      const response = await request(app)
        .patch(`/api/v1/student/notifications/${notificationId}/read`)
        .set('Cookie', ['educraft_session=mock_cookie'])
        .send({ read: true });

      expect(response.status).toBe(200);
      expect(service).toHaveBeenCalledWith(student.id, notificationId, true);
    });

    it('rejects answers for a practice submission when a required question ID is invalid', async () => {
      const service = vi.spyOn(studentPracticeService, 'submitPracticeSession');

      const response = await request(app)
        .post(`/api/v1/student/practice-sessions/${lessonId}/submissions`)
        .set('Cookie', ['educraft_session=mock_cookie'])
        .send({ answers: [{ questionId: 'invalid-id', answer: 'A' }] });

      expect(response.status).toBe(400);
      expect(service).not.toHaveBeenCalled();
    });
  });
});
