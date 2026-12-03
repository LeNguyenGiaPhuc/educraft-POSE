export type WrittenSourceCandidate = {
  segmentId: string;
  segmentStatus: 'PENDING' | 'PROCESSING' | 'PROCESSED' | 'FAILED';
  versionStatus: 'PENDING' | 'PROCESSING' | 'PROCESSED' | 'FAILED';
  publishedAt: Date | null;
  materialStatus: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  sourceClassroomSubjectId: string;
};

export type WrittenEligibilityInput = {
  markingCriteria: string | null;
  classroomSubjectId: string;
  sources: WrittenSourceCandidate[];
};

export type WrittenEligibility =
  | { eligible: true; segmentIds: string[] }
  | { eligible: false; reason: 'MISSING_CRITERIA' | 'MISSING_SOURCE' };

export function evaluateWrittenEligibility(input: WrittenEligibilityInput): WrittenEligibility {
  if (!input.markingCriteria?.trim()) {
    return { eligible: false, reason: 'MISSING_CRITERIA' };
  }

  const segmentIds = [...new Set(input.sources
    .filter((source) =>
      source.segmentStatus === 'PROCESSED' &&
      source.versionStatus === 'PROCESSED' &&
      source.publishedAt !== null &&
      // Accepted answers keep their originally published citation after archival.
      source.materialStatus !== 'DRAFT' &&
      source.sourceClassroomSubjectId === input.classroomSubjectId
    )
    .map((source) => source.segmentId))];

  return segmentIds.length > 0
    ? { eligible: true, segmentIds }
    : { eligible: false, reason: 'MISSING_SOURCE' };
}
