export type WrittenGradingAnswerInput = {
  answerId: string;
  questionId: string;
  prompt: string;
  answer: string;
  maxPoints: number;
  markingCriteria: string;
  segments: Array<{ id: string; content: string; positionLabel: string }>;
};

export type WrittenGradingSuggestion = {
  answerId: string;
  questionId: string;
  suggestedPoints: number;
  feedback: string;
  evidence: string;
  citations: Array<{ segmentId: string; excerpt?: string }>;
};

export type WrittenGradingDraftResult = {
  suggestions: WrittenGradingSuggestion[];
};

export interface WrittenGradingProvider {
  grade(input: { answers: WrittenGradingAnswerInput[] }): Promise<WrittenGradingDraftResult>;
}

export class UnavailableWrittenGradingProvider implements WrittenGradingProvider {
  async grade(): Promise<WrittenGradingDraftResult> {
    throw Object.assign(new Error('Dịch vụ AI chấm tự luận chưa được cấu hình.'), {
      code: 'AI_PROVIDER_UNAVAILABLE',
    });
  }
}

export let writtenGradingProvider: WrittenGradingProvider = new UnavailableWrittenGradingProvider();

export function setWrittenGradingProvider(provider: WrittenGradingProvider): void {
  writtenGradingProvider = provider;
}
