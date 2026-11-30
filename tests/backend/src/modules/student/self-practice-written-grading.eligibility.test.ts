import { describe, expect, it } from 'vitest';
import { evaluateSelfPracticeWrittenEligibility } from '../../../../../backend/src/modules/student/self-practice-written-grading.eligibility.js';

const subjectId = '11111111-1111-4111-8111-111111111111';

describe('self-practice written grading eligibility', () => {
  it('rejects a session without marking criteria', () => {
    expect(evaluateSelfPracticeWrittenEligibility({
      markingCriteria: '  ',
      classroomSubjectId: subjectId,
      sources: [{ segmentId: 'segment-1', segmentStatus: 'PROCESSED', sourceClassroomSubjectId: subjectId }],
    })).toEqual({ eligible: false, reason: 'MISSING_CRITERIA' });
  });

  it('rejects when no cited segment is processed', () => {
    expect(evaluateSelfPracticeWrittenEligibility({
      markingCriteria: 'Nêu đúng ý', classroomSubjectId: subjectId,
      sources: [{ segmentId: 'segment-1', segmentStatus: 'PROCESSING', sourceClassroomSubjectId: subjectId }],
    })).toEqual({ eligible: false, reason: 'MISSING_SOURCE' });
  });

  it('filters another classroom subject and deduplicates segment IDs', () => {
    expect(evaluateSelfPracticeWrittenEligibility({
      markingCriteria: 'Nêu đúng ý', classroomSubjectId: subjectId,
      sources: [
        { segmentId: 'segment-1', segmentStatus: 'PROCESSED', sourceClassroomSubjectId: subjectId },
        { segmentId: 'segment-1', segmentStatus: 'PROCESSED', sourceClassroomSubjectId: subjectId },
        { segmentId: 'segment-2', segmentStatus: 'PROCESSED', sourceClassroomSubjectId: '22222222-2222-4222-8222-222222222222' },
      ],
    })).toEqual({ eligible: true, segmentIds: ['segment-1'] });
  });

  it('uses persisted processed citations without checking current publication state', () => {
    expect(evaluateSelfPracticeWrittenEligibility({
      markingCriteria: 'Nêu đúng ý', classroomSubjectId: subjectId,
      sources: [{ segmentId: 'segment-1', segmentStatus: 'PROCESSED', sourceClassroomSubjectId: subjectId }],
    })).toEqual({ eligible: true, segmentIds: ['segment-1'] });
  });
});
