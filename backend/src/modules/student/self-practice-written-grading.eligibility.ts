export type SelfPracticeWrittenSource = {
  segmentId: string;
  segmentStatus: 'PENDING' | 'PROCESSING' | 'PROCESSED' | 'FAILED';
  sourceClassroomSubjectId: string;
};

export type SelfPracticeWrittenEligibility =
  | { eligible: true; segmentIds: string[] }
  | { eligible: false; reason: 'MISSING_CRITERIA' | 'MISSING_SOURCE' };

/**
 * Self-practice questions carry an immutable citation snapshot.  Once a cited
 * segment was processed for the same classroom subject, later publication or
 * material lifecycle changes must not invalidate a submitted session.
 */
export function evaluateSelfPracticeWrittenEligibility(input: {
  markingCriteria: string | null;
  classroomSubjectId: string;
  sources: SelfPracticeWrittenSource[];
}): SelfPracticeWrittenEligibility {
  if (!input.markingCriteria?.trim()) {
    return { eligible: false, reason: 'MISSING_CRITERIA' };
  }

  const segmentIds = [...new Set(input.sources
    .filter((source) =>
      source.segmentStatus === 'PROCESSED' &&
      source.sourceClassroomSubjectId === input.classroomSubjectId
    )
    .map((source) => source.segmentId))];

  return segmentIds.length > 0
    ? { eligible: true, segmentIds }
    : { eligible: false, reason: 'MISSING_SOURCE' };
}
