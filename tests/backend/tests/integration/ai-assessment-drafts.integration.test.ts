import { describe, expect, it } from 'vitest';
import { Prisma } from '@prisma/client';

function model(name: string) {
  const found = Prisma.dmmf.datamodel.models.find((candidate) => candidate.name === name);
  expect(found, `Missing Prisma model ${name}`).toBeDefined();
  return found!;
}

function field(modelName: string, fieldName: string) {
  const found = model(modelName).fields.find((candidate) => candidate.name === fieldName);
  expect(found, `Missing ${modelName}.${fieldName}`).toBeDefined();
  return found!;
}

describe('AI assessment draft persistence contract', () => {
  it('stores coordination fields for self-practice written grading', () => {
    expect(field('SelfPracticeSession', 'grading_attempt_id').type).toBe('String');
    expect(field('SelfPracticeSession', 'grading_requested_at').type).toBe('DateTime');
    expect(field('SelfPracticeSession', 'grading_started_at').type).toBe('DateTime');
    expect(field('SelfPracticeSession', 'grading_completed_at').type).toBe('DateTime');
    expect(field('SelfPracticeSession', 'last_grading_error_code').type).toBe('String');
    expect(Prisma.dmmf.datamodel.enums.find((item) => item.name === 'AutomationJobType')?.values.map((item) => item.name)).toContain('SELF_PRACTICE_WRITTEN_GRADING');
  });

  it('versions notebook analysis independently from the official assessment', () => {
    expect(field('NotebookSubmission', 'analysis_version').type).toBe('Int');
    expect(field('NotebookSubmission', 'analysis_requested_at').type).toBe('DateTime');
    expect(field('NotebookSubmission', 'analysis_started_at').type).toBe('DateTime');
    expect(field('NotebookSubmission', 'analysis_completed_at').type).toBe('DateTime');
    expect(field('NotebookAIDraft', 'analysis_version').type).toBe('Int');
    expect(field('NotebookSubmission', 'assessment').type).toBe('NotebookAssessment');
  });

  it('keeps one versioned Teacher-only written draft beside official grading fields', () => {
    expect(field('ExerciseSubmission', 'grading_version').type).toBe('Int');
    expect(field('ExerciseSubmission', 'aiDraft').type).toBe('ExerciseAIDraft');
    expect(field('ExerciseSubmission', 'total_score').type).toBe('Decimal');

    const submissionRelation = field('ExerciseAIDraft', 'submission');
    expect(submissionRelation.relationFromFields).toEqual(['submission_id']);
    expect(field('ExerciseAIDraft', 'submission_id').isId).toBe(true);
  });

  it('stores precise per-answer suggestions and source citations', () => {
    expect(field('ExerciseAIAnswerSuggestion', 'suggested_points').type).toBe('Decimal');
    expect(field('ExerciseAIAnswerSuggestion', 'status').type).toBe('AIAnswerSuggestionStatus');
    expect(field('ExerciseAIAnswerSuggestion', 'citations').type).toBe(
      'ExerciseAIAnswerCitation'
    );
    expect(field('ExerciseAIAnswerCitation', 'segment').type).toBe('MaterialSegment');
  });
});
