import { describe, expect, it } from 'vitest';
import { evaluateWrittenEligibility } from '../../../../../../backend/src/modules/teacher/written-grading/written-grading-eligibility.js';

const validSource = {
  segmentId: 'segment-1',
  segmentStatus: 'PROCESSED' as const,
  versionStatus: 'PROCESSED' as const,
  publishedAt: new Date('2026-11-29T12:00:00.000Z'),
  materialStatus: 'PUBLISHED' as const,
  sourceClassroomSubjectId: 'subject-1',
};

describe('written grading eligibility', () => {
  it.each([null, '', '   '])('requires non-empty marking criteria', (markingCriteria) => {
    expect(evaluateWrittenEligibility({
      markingCriteria,
      classroomSubjectId: 'subject-1',
      sources: [validSource],
    })).toEqual({ eligible: false, reason: 'MISSING_CRITERIA' });
  });

  it('requires at least one verified processed and published source', () => {
    expect(evaluateWrittenEligibility({
      markingCriteria: 'Nêu đúng hai ý',
      classroomSubjectId: 'subject-1',
      sources: [{ ...validSource, versionStatus: 'FAILED' }],
    })).toEqual({ eligible: false, reason: 'MISSING_SOURCE' });
  });

  it('rejects a source belonging to another taught subject', () => {
    expect(evaluateWrittenEligibility({
      markingCriteria: 'Nêu đúng hai ý',
      classroomSubjectId: 'subject-1',
      sources: [{ ...validSource, sourceClassroomSubjectId: 'subject-2' }],
    })).toEqual({ eligible: false, reason: 'MISSING_SOURCE' });
  });

  it('returns only verified source segment IDs', () => {
    expect(evaluateWrittenEligibility({
      markingCriteria: 'Nêu đúng hai ý',
      classroomSubjectId: 'subject-1',
      sources: [validSource, { ...validSource, segmentId: 'segment-2', materialStatus: 'DRAFT' }],
    })).toEqual({ eligible: true, segmentIds: ['segment-1'] });
  });
});

it('retains a published citation snapshot for accepted work after the material is archived', () => {
  expect(evaluateWrittenEligibility({ markingCriteria: 'Hai ý', classroomSubjectId: 'subject-1', sources: [{ ...validSource, materialStatus: 'ARCHIVED' }] })).toEqual({ eligible: true, segmentIds: ['segment-1'] });
});
