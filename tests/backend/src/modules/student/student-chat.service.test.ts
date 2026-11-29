import { afterEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../../../../../backend/src/lib/prisma.js';
import { studentService } from '../../../../../backend/src/modules/student/student.service.js';
import { studentTutorAiProvider } from '../../../../../backend/src/modules/student/student-tutor-ai.provider.js';

const studentId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const conversationId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const classroomSubjectId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function mockConversationAccess() {
  vi.spyOn(prisma.aIConversation, 'findFirst').mockResolvedValue({ id: conversationId, classroom_id: 'class-1' } as never);
  vi.spyOn(prisma.classroomEnrollment, 'findFirst').mockResolvedValue({ id: 'enrollment-1' } as never);
}

describe('Student subject-scoped chat', () => {
  afterEach(() => vi.restoreAllMocks());

  it('grounds a turn in the explicitly selected current subject', async () => {
    mockConversationAccess();
    vi.spyOn(prisma.classroomSubject, 'findFirst').mockResolvedValue({ id: classroomSubjectId, subject: { name: 'Lịch sử' } } as never);
    vi.spyOn(prisma.materialSegment, 'findMany').mockResolvedValue([{
      id: 'segment-1',
      content: 'Nhà Lý dời đô về Thăng Long.',
      position_label: 'Trang 1',
      materialVersion: { material: { file_name: 'Đại Việt.docx', lesson: { title: 'Thời Lý' } } },
    }] as never);
    const previousTurns = vi.spyOn(prisma.aIChatTurn, 'findMany').mockResolvedValue([] as never);
    vi.spyOn(prisma.aIChatTurn, 'create').mockResolvedValue({ id: 'turn-1', status: 'PENDING', created_at: new Date('2026-11-29T00:00:00.000Z') } as never);
    vi.spyOn(prisma.aIConversation, 'update').mockResolvedValue({} as never);
    vi.spyOn(prisma.aIMessage, 'create').mockResolvedValue({ content: 'Xin chào!' } as never);
    vi.spyOn(prisma.aIChatTurn, 'update').mockResolvedValue({} as never);
    const ai = vi.spyOn(studentTutorAiProvider, 'answer').mockResolvedValue({ answerType: 'GREETING', answer: 'Xin chào!', citations: [] });

    const result = await studentService.sendChatTurn(studentId, conversationId, {
      question: 'Xin chào',
      classroomSubjectId,
    });

    expect(ai).toHaveBeenCalledWith({
      purpose: 'CHAT',
      subjectName: 'Lịch sử',
      question: 'Xin chào',
      history: [],
      sources: [{ id: 'segment-1', label: 'Thời Lý · Đại Việt.docx · Trang 1', content: 'Nhà Lý dời đô về Thăng Long.' }],
    });
    expect(previousTurns).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        conversation_id: conversationId,
        status: 'ANSWERED',
        messages: { some: { role: 'USER', attributed_classroom_subject_id: classroomSubjectId } },
      },
    }));
    expect(result).toMatchObject({ status: 'ANSWERED', message: 'Xin chào!', citations: [] });
  });

  it('rejects a subject outside the conversation classroom before reading sources', async () => {
    mockConversationAccess();
    vi.spyOn(prisma.classroomSubject, 'findFirst').mockResolvedValue(null);
    const segments = vi.spyOn(prisma.materialSegment, 'findMany');
    const ai = vi.spyOn(studentTutorAiProvider, 'answer');

    await expect(studentService.sendChatTurn(studentId, conversationId, {
      question: 'Giải thích bài học',
      classroomSubjectId,
    })).rejects.toMatchObject({ statusCode: 403 });

    expect(segments).not.toHaveBeenCalled();
    expect(ai).not.toHaveBeenCalled();
  });
});
