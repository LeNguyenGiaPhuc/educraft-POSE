import { afterEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../../../../../backend/src/lib/prisma.js';
import { studentService } from '../../../../../backend/src/modules/student/student.service.js';
import { studentTutorAiProvider } from '../../../../../backend/src/modules/student/student-tutor-ai.provider.js';
import { studentChatRepository } from '../../../../../backend/src/modules/student/student-chat.repository.js';
import { studentChatService } from '../../../../../backend/src/modules/student/student-chat.service.js';
import { decodeStudentChatCursor } from '../../../../../backend/src/modules/student/student-chat.schemas.js';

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

describe('Student merged chat timeline', () => {
  afterEach(() => vi.restoreAllMocks());

  it('merges owned conversation partitions, keeps legacy messages, and returns display order', async () => {
    const createdAt = new Date('2026-11-29T10:00:00.000Z');
    vi.spyOn(studentChatRepository, 'findOwnedMessages').mockResolvedValue([
      {
        id: '00000000-0000-4000-8000-000000000003', role: 'ASSISTANT',
        content: 'Câu trả lời', created_at: new Date('2026-11-29T10:01:00.000Z'),
        attributed_classroom_subject_id: null,
        turn: { conversation_id: 'conversation-2', status: 'ANSWERED' },
        citations: [{
          segment_id: 'segment-1', excerpt: 'Nhà Lý dời đô',
          segment: {
            position_label: 'Trang 1',
            materialVersion: { material: { file_name: 'Đại Việt.docx', lesson: { title: 'Thời Lý' } } },
          },
        }],
      },
      {
        id: '00000000-0000-4000-8000-000000000002', role: 'USER',
        content: 'Hỏi bài', created_at: createdAt,
        attributed_classroom_subject_id: null,
        turn: { conversation_id: 'conversation-1', status: 'ANSWERED' }, citations: [],
      },
    ] as never);
    vi.spyOn(studentChatRepository, 'findActiveSubjects').mockResolvedValue([{
      id: classroomSubjectId, classroom_id: 'class-1',
      subject: { name: 'Lịch sử' }, classroom: { name: '11A2' },
    }] as never);

    const result = await studentChatService.getTimeline(studentId, { limit: 2 });

    expect(result.messages.map((message) => message.id)).toEqual([
      '00000000-0000-4000-8000-000000000002',
      '00000000-0000-4000-8000-000000000003',
    ]);
    expect(result.messages[0].classroomSubjectId).toBeNull();
    expect(result.messages[1].citations[0]).toEqual({
      segmentId: 'segment-1', excerpt: 'Nhà Lý dời đô',
      label: 'Thời Lý · Đại Việt.docx · Trang 1',
    });
    expect(result.readOnly).toBe(false);
    expect(result.subjects[0]).toMatchObject({ id: classroomSubjectId, name: 'Lịch sử' });
  });

  it('uses an opaque stable cursor for equal timestamps without gaps', async () => {
    const createdAt = new Date('2026-11-29T10:00:00.000Z');
    vi.spyOn(studentChatRepository, 'findOwnedMessages').mockResolvedValue([
      { id: '00000000-0000-4000-8000-000000000003', created_at: createdAt },
      { id: '00000000-0000-4000-8000-000000000002', created_at: createdAt },
      { id: '00000000-0000-4000-8000-000000000001', created_at: createdAt },
    ] as never);
    vi.spyOn(studentChatRepository, 'findActiveSubjects').mockResolvedValue([]);

    const result = await studentChatService.getTimeline(studentId, { limit: 2 });

    expect(result.hasMore).toBe(true);
    expect(decodeStudentChatCursor(result.nextCursor!)).toEqual({
      createdAt: createdAt.toISOString(),
      id: '00000000-0000-4000-8000-000000000002',
    });
  });

  it('returns history-only mode when the Student has no active classroom', async () => {
    vi.spyOn(studentChatRepository, 'findOwnedMessages').mockResolvedValue([]);
    vi.spyOn(studentChatRepository, 'findActiveSubjects').mockResolvedValue([]);

    await expect(studentChatService.getTimeline(studentId, { limit: 50 })).resolves.toMatchObject({
      messages: [], subjects: [], readOnly: true, hasMore: false, nextCursor: null,
    });
  });
});

describe('Student global chat turns', () => {
  afterEach(() => vi.restoreAllMocks());

  function arrangeTurn() {
    vi.spyOn(studentChatRepository, 'findCurrentSubject').mockResolvedValue({
      id: classroomSubjectId,
      classroom_id: 'class-1',
      subject: { name: 'Lịch sử' },
    } as never);
    vi.spyOn(studentChatRepository, 'findOrCreateConversation').mockResolvedValue({
      id: conversationId, classroom_id: 'class-1',
    } as never);
    vi.spyOn(studentChatRepository, 'findEligibleSources').mockResolvedValue([{
      id: 'segment-1', content: 'Nhà Lý dời đô về Thăng Long.', position_label: 'Trang 1',
      materialVersion: { material: { file_name: 'Đại Việt.docx', lesson: { title: 'Thời Lý' } } },
    }] as never);
    vi.spyOn(studentChatRepository, 'findSubjectHistory').mockResolvedValue([] as never);
    vi.spyOn(studentChatRepository, 'createPendingTurn').mockResolvedValue({
      id: 'turn-1', status: 'PENDING', created_at: new Date('2026-11-29T12:00:00.000Z'),
    } as never);
    vi.spyOn(studentChatRepository, 'completeTurn').mockResolvedValue({
      messageId: 'assistant-1', completedAt: new Date('2026-11-29T12:00:01.000Z'),
    } as never);
  }

  it('reuses an internal current-class conversation and keeps subject grounding', async () => {
    arrangeTurn();
    const ai = vi.spyOn(studentTutorAiProvider, 'answer').mockResolvedValue({
      answerType: 'GROUNDED', answer: 'Nhà Lý dời đô về Thăng Long.',
      citations: [{ segmentId: 'segment-1', excerpt: 'Nhà Lý dời đô về Thăng Long.' }],
    });

    const result = await studentChatService.sendTurn(studentId, {
      question: 'Nhà Lý dời đô về đâu?', classroomSubjectId,
    });

    expect(studentChatRepository.findOrCreateConversation).toHaveBeenCalledWith(studentId, 'class-1');
    expect(ai).toHaveBeenCalledWith(expect.objectContaining({
      purpose: 'CHAT', subjectName: 'Lịch sử',
      sources: [{
        id: 'segment-1',
        label: 'Thời Lý · Đại Việt.docx · Trang 1',
        content: 'Nhà Lý dời đô về Thăng Long.',
      }],
    }));
    expect(studentChatRepository.completeTurn).toHaveBeenCalledWith(expect.objectContaining({
      turnId: 'turn-1', studentId, classroomSubjectId,
    }));
    expect(result).toMatchObject({ status: 'ANSWERED', message: 'Nhà Lý dời đô về Thăng Long.' });
  });

  it('rejects a subject outside the active enrollment before reading sources', async () => {
    vi.spyOn(studentChatRepository, 'findCurrentSubject').mockResolvedValue(null);
    const sources = vi.spyOn(studentChatRepository, 'findEligibleSources');

    await expect(studentChatService.sendTurn(studentId, {
      question: 'Câu hỏi', classroomSubjectId,
    })).rejects.toMatchObject({ statusCode: 403 });
    expect(sources).not.toHaveBeenCalled();
  });

  it('supports greetings and insufficient sources without inventing citations', async () => {
    arrangeTurn();
    vi.spyOn(studentChatRepository, 'findEligibleSources').mockResolvedValue([]);
    vi.spyOn(studentTutorAiProvider, 'answer').mockResolvedValue({
      answerType: 'GREETING', answer: 'Xin chào!', citations: [],
    });

    await expect(studentChatService.sendTurn(studentId, {
      question: 'Xin chào', classroomSubjectId,
    })).resolves.toMatchObject({ status: 'ANSWERED', citations: [] });
  });

  it('keeps the saved question and marks the turn failed when the provider fails', async () => {
    arrangeTurn();
    vi.spyOn(studentTutorAiProvider, 'answer').mockRejectedValue(new Error('provider failed'));
    const fail = vi.spyOn(studentChatRepository, 'failTurn').mockResolvedValue({
      completedAt: new Date('2026-11-29T12:00:01.000Z'),
    } as never);

    await expect(studentChatService.sendTurn(studentId, {
      question: 'Câu hỏi', classroomSubjectId,
    })).rejects.toThrow('provider failed');
    expect(fail).toHaveBeenCalledWith('turn-1', expect.any(String));
  });
});
