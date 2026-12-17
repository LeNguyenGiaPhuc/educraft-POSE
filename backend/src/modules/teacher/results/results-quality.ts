export interface ExerciseQualityActivity {
  id: string;
  title: string;
  exerciseType: string;
  publishedAt: Date | null;
  maxPoints: number;
}

export interface ExerciseQualitySubmission {
  activityId: string;
  status: string;
  totalScore: number | null;
}

export interface ExerciseQualityPoint {
  id: string;
  title: string;
  exerciseType: string;
  publishedAt: Date | null;
  gradedCount: number;
  averagePercent: number;
}

export interface ExerciseQualitySummary {
  gradedCount: number;
  averagePercent: number | null;
  bands: { under50: number; from50To79: number; from80: number };
  recentActivities: ExerciseQualityPoint[];
  lowestActivity: ExerciseQualityPoint | null;
  trendDeltaPercent: number | null;
}

export function summarizeExerciseQuality(
  activities: ExerciseQualityActivity[],
  submissions: ExerciseQualitySubmission[],
  studentCount: number,
): ExerciseQualitySummary {
  const activityById = new Map(activities.map((activity) => [activity.id, activity]));
  const scoresByActivity = new Map<string, number[]>();
  const bands = { under50: 0, from50To79: 0, from80: 0 };
  let scoreSum = 0;
  let gradedCount = 0;

  for (const submission of submissions) {
    const activity = activityById.get(submission.activityId);
    if (submission.status !== 'GRADED' || submission.totalScore === null || !activity || activity.maxPoints <= 0) {
      continue;
    }
    const percent = Math.min(100, Math.max(0, submission.totalScore / activity.maxPoints * 100));
    if (!Number.isFinite(percent)) continue;
    gradedCount += 1;
    scoreSum += percent;
    if (percent < 50) bands.under50 += 1;
    else if (percent < 80) bands.from50To79 += 1;
    else bands.from80 += 1;
    const scores = scoresByActivity.get(activity.id) ?? [];
    scores.push(percent);
    scoresByActivity.set(activity.id, scores);
  }

  const activityPoints: ExerciseQualityPoint[] = [];
  for (const activity of activities) {
    const scores = scoresByActivity.get(activity.id);
    if (!scores?.length) continue;
    activityPoints.push({
      id: activity.id,
      title: activity.title,
      exerciseType: activity.exerciseType,
      publishedAt: activity.publishedAt,
      gradedCount: scores.length,
      averagePercent: scores.reduce((sum, score) => sum + score, 0) / scores.length,
    });
  }

  activityPoints.sort((first, second) =>
    (first.publishedAt?.getTime() ?? 0) - (second.publishedAt?.getTime() ?? 0) || first.id.localeCompare(second.id));
  const recentActivities = activityPoints.slice(-5);
  const lowestActivity = activityPoints.reduce<ExerciseQualityPoint | null>((lowest, item) =>
    !lowest || item.averagePercent < lowest.averagePercent ? item : lowest, null);

  let trendDeltaPercent: number | null = null;
  if (activityPoints.length >= 2) {
    const previous = activityPoints[activityPoints.length - 2];
    const latest = activityPoints[activityPoints.length - 1];
    const minimumSamples = Math.max(1, Math.ceil(studentCount / 2));
    if (previous.gradedCount >= minimumSamples && latest.gradedCount >= minimumSamples) {
      trendDeltaPercent = latest.averagePercent - previous.averagePercent;
    }
  }

  return {
    gradedCount,
    averagePercent: gradedCount > 0 ? scoreSum / gradedCount : null,
    bands,
    recentActivities,
    lowestActivity,
    trendDeltaPercent,
  };
}
