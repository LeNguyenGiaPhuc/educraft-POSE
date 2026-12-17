import { describe, expect, it } from 'vitest';
import { summarizeExerciseQuality } from '../../../../../../backend/src/modules/teacher/results/results-quality.js';

const activities = [
  { id: 'quiz', title: 'Quiz đầu giờ', exerciseType: 'QUIZ', publishedAt: new Date('2026-12-01T08:00:00Z'), maxPoints: 10 },
  { id: 'written', title: 'Tự luận cuối bài', exerciseType: 'WRITTEN', publishedAt: new Date('2026-12-02T08:00:00Z'), maxPoints: 20 },
];

describe('summarizeExerciseQuality', () => {
  it('normalizes different point scales before calculating class average and bands', () => {
    const result = summarizeExerciseQuality(activities, [
      { activityId: 'quiz', status: 'GRADED', totalScore: 8 },
      { activityId: 'written', status: 'GRADED', totalScore: 10 },
      { activityId: 'written', status: 'PENDING', totalScore: null },
    ], 3);

    expect(result.gradedCount).toBe(2);
    expect(result.averagePercent).toBe(65);
    expect(result.bands).toEqual({ under50: 0, from50To79: 1, from80: 1 });
    expect(result.recentActivities.map((item) => item.averagePercent)).toEqual([80, 50]);
    expect(result.trendDeltaPercent).toBeNull(); // One graded submission per activity is below half of a three-student class.
  });

  it('reports trend only when two activities have enough graded submissions', () => {
    const submissions = [
      { activityId: 'quiz', status: 'GRADED', totalScore: 8 },
      { activityId: 'quiz', status: 'GRADED', totalScore: 6 },
      { activityId: 'written', status: 'GRADED', totalScore: 18 },
      { activityId: 'written', status: 'GRADED', totalScore: 16 },
    ];
    const result = summarizeExerciseQuality(activities, submissions, 2);
    expect(result.trendDeltaPercent).toBe(15);
    expect(result.lowestActivity?.id).toBe('quiz');
  });

  it('excludes missing scores and zero-point activities without fabricating 0%', () => {
    const result = summarizeExerciseQuality(
      [{ ...activities[0], maxPoints: 0 }],
      [{ activityId: 'quiz', status: 'GRADED', totalScore: 0 }],
      1,
    );
    expect(result.gradedCount).toBe(0);
    expect(result.averagePercent).toBeNull();
    expect(result.recentActivities).toEqual([]);
  });

  it('keeps only the five latest activities and bounds abnormal scores', () => {
    const sixActivities = Array.from({ length: 6 }, (_, index) => ({
      ...activities[0],
      id: `activity-${index}`,
      publishedAt: new Date(`2026-12-0${index + 1}T08:00:00Z`),
    }));
    const submissions = sixActivities.map((activity, index) => ({
      activityId: activity.id,
      status: 'GRADED',
      totalScore: index === 5 ? 20 : index,
    }));
    const result = summarizeExerciseQuality(sixActivities, submissions, 1);
    expect(result.recentActivities.map((item) => item.id)).toEqual([
      'activity-1', 'activity-2', 'activity-3', 'activity-4', 'activity-5',
    ]);
    expect(result.recentActivities[4].averagePercent).toBe(100);
    expect(result.bands.from80).toBe(1);
  });
});
