import { studentChatRepository } from './student-chat.repository.js';
import { AppError, ForbiddenError } from '../../shared/errors/app-error.js';
import { studentTutorAiProvider } from './student-tutor-ai.provider.js';
import {
  encodeStudentChatCursor,
  type StudentChatCursor,
} from './student-chat.schemas.js';

type TimelineInput = { limit: number; before?: StudentChatCursor };

function citationLabel(citation: {
  segment: {
    position_label: string;
    materialVersion: { file_name?: string | null; material: { file_name: string; lesson: { title: string } } };
  };
}): string {
  const version = citation.segment.materialVersion;
  const material = version.material;
  return `${material.lesson.title} · ${version.file_name ?? material.file_name} · ${citation.segment.position_label}`;
}

export const studentChatService = {
  async getTimeline(studentId: string, input: TimelineInput) {
    const [rows, activeSubjects] = await Promise.all([
      studentChatRepository.findOwnedMessages(studentId, input),
      studentChatRepository.findActiveSubjects(studentId),
    ]);
    const hasMore = rows.length > input.limit;
    const pageRows = rows.slice(0, input.limit);
    const oldest = pageRows.at(-1);

    const messages = pageRows.reverse().map((message) => ({
      id: message.id,
      conversationId: message.turn?.conversation_id ?? null,
      role: message.role,
      content: message.content,
      status: message.turn?.status ?? null,
      classroomSubjectId: message.attributed_classroom_subject_id ?? null,
      createdAt: message.created_at.toISOString(),
      citations: (message.citations ?? []).map((citation) => ({
        segmentId: citation.segment_id,
        excerpt: citation.excerpt ?? '',
        label: citationLabel(citation),
      })),
    }));

    return {
      messages,
      subjects: activeSubjects.map((item) => ({
        id: item.id,
        name: item.subject.name,
        classroomId: item.classroom_id,
        classroomName: item.classroom.name,
      })),
      readOnly: activeSubjects.length === 0,
      hasMore,
      nextCursor: hasMore && oldest
        ? encodeStudentChatCursor({ createdAt: oldest.created_at.toISOString(), id: oldest.id })
        : null,
    };
  },

  async sendTurn(
    studentId: string,
    input: { question: string; classroomSubjectId: string }
  ) {
    const subject = await studentChatRepository.findCurrentSubject(
      studentId,
      input.classroomSubjectId
    );
    if (!subject) {
      throw new ForbiddenError('Chỉ có thể hỏi trong môn học của lớp hiện tại');
    }

    const [conversation, segments, previous] = await Promise.all([
      studentChatRepository.findOrCreateConversation(studentId, subject.classroom_id),
      studentChatRepository.findEligibleSources(subject.id),
      studentChatRepository.findSubjectHistory(studentId, subject.id),
    ]);

    const terms = input.question
      .toLocaleLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((term) => term.length > 2);
    const sources = segments
      .map((segment) => ({
        segment,
        score: terms.reduce(
          (score, term) => score + (segment.content.toLocaleLowerCase().includes(term) ? 1 : 0),
          0
        ),
      }))
      .sort((left, right) => right.score - left.score)
      .slice(0, 6)
      .map(({ segment }) => ({
        id: segment.id,
        label: `${segment.materialVersion.material.lesson.title} · ${segment.materialVersion.material.file_name} · ${segment.position_label}`,
        content: segment.content,
      }));
    const history = previous
      .reverse()
      .flatMap((turn) => turn.messages.map((message) => ({
        role: message.role === 'USER' ? 'user' as const : 'model' as const,
        content: message.content,
      })));
    const turn = await studentChatRepository.createPendingTurn(
      conversation.id,
      subject.id,
      input.question
    );

    try {
      const answer = await studentTutorAiProvider.answer({
        purpose: 'CHAT',
        subjectName: subject.subject.name,
        question: input.question,
        history,
        sources,
      });
      const completed = await studentChatRepository.completeTurn({
        turnId: turn.id,
        studentId,
        classroomSubjectId: subject.id,
        answer: answer.answer,
        citations: answer.citations,
      });
      return {
        id: turn.id,
        status: 'ANSWERED' as const,
        createdAt: turn.created_at.toISOString(),
        completedAt: completed.completedAt.toISOString(),
        message: answer.answer,
        citations: answer.citations,
      };
    } catch (error) {
      const message = error instanceof AppError && error.statusCode === 503
        ? 'Dịch vụ AI hiện chưa được bật. Câu hỏi đã được lưu, bạn có thể thử lại sau.'
        : 'Trợ lý AI chưa thể trả lời lúc này. Câu hỏi đã được lưu, vui lòng thử lại.';
      await studentChatRepository.failTurn(turn.id, message);
      if (error instanceof AppError && error.statusCode === 503) {
        return {
          id: turn.id,
          status: 'FAILED' as const,
          createdAt: turn.created_at.toISOString(),
          message,
          citations: [],
        };
      }
      throw error;
    }
  },
};
