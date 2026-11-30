export type StudentSummaryPrompt = { messageId: string; content: string };
export type StudentSummaryResult = {
  summary: string;
  topics: Array<{ label: string; sourceMessageIds: string[] }>;
  learningSignals: string[];
};

export interface StudentSummaryProvider {
  summarize(input: {
    subjectName: string;
    previousSummary: string | null;
    existingTopicLabels: string[];
    prompts: StudentSummaryPrompt[];
  }): Promise<StudentSummaryResult>;
}

class UnavailableStudentSummaryProvider implements StudentSummaryProvider {
  async summarize(): Promise<StudentSummaryResult> {
    throw Object.assign(new Error('Dịch vụ tóm tắt AI chưa được cấu hình.'), {
      code: 'AI_PROVIDER_UNAVAILABLE',
    });
  }
}

export let studentSummaryProvider: StudentSummaryProvider = new UnavailableStudentSummaryProvider();

export function setStudentSummaryProvider(provider: StudentSummaryProvider): void {
  studentSummaryProvider = provider;
}

export function resetStudentSummaryProvider(): void {
  studentSummaryProvider = new UnavailableStudentSummaryProvider();
}
