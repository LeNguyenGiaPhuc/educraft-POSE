import type { NotebookAIDraft } from '@prisma/client';

type Submission = {
  processing_status: string;
  analysis_version: number;
  aiDraft: Pick<NotebookAIDraft, 'analysis_version' | 'suggestions' | 'generated_at'> | null;
};

export function notebookFeedback(submission: Submission, criteria: { id: string; content: string }[]) {
  const draft = submission.aiDraft;
  if (submission.processing_status !== 'PROCESSED' || !draft ||
      draft.analysis_version !== submission.analysis_version) return null;

  const suggestions = Array.isArray(draft.suggestions) ? draft.suggestions : [];
  const results = criteria.map((criterion) => {
    const item = suggestions.find((value) =>
      value && typeof value === 'object' && !Array.isArray(value) && (value.criterionId ?? value.criterion_id) === criterion.id
    );
    const suggestion = item && typeof item === 'object' && !Array.isArray(item) ? item : null;
    const status = suggestion?.status;
    return {
      criterion: { id: criterion.id, content: criterion.content },
      status: status === 'RECORDED' || status === 'NEEDS_SUPPLEMENTATION' ? status : 'UNDETERMINED',
      note: typeof suggestion?.note === 'string' ? suggestion.note : null,
      evidence: typeof suggestion?.evidence === 'string' ? suggestion.evidence : null,
    };
  });
  return { reviewed_at: draft.generated_at, evaluator: null, teacher_comment: null, results };
}
