import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import { ProfilePage } from '../../../../../../frontend/src/features/student/profile/ProfilePage';
const membership = { classroom: { id: 'class', name: '11A', status: 'ACTIVE' }, leftAt: null, subjects: [{ id: 'cs', name: 'History' }] };
const points = [
  { id: 'p1', stream: 'SELF_PRACTICE', self_practice_session_id: 'practice-1', classroom_subject_id: 'cs', lesson_id: 'l1', lesson: { id: 'l1', title: 'L1' }, occurred_at: '2026-12-01', earned_points: 3, max_points: 5 },
  { id: 'p2', stream: 'SELF_PRACTICE', self_practice_session_id: 'practice-1', classroom_subject_id: 'cs', lesson_id: 'l2', lesson: { id: 'l2', title: 'L2' }, occurred_at: '2026-12-01', earned_points: 4, max_points: 5 },
  { id: 'p3', stream: 'ASSIGNED', exercise_submission_id: 'submission-1', classroom_subject_id: 'cs', lesson_id: 'l1', lesson: { id: 'l1', title: 'L1' }, occurred_at: '2026-12-01', earned_points: 4, max_points: 5 },
];
vi.mock('../../../../../../frontend/src/lib/api/useApiData', () => ({ useApiData: (path: string) => ({ loading: false, error: '', data: path.endsWith('workspace') ? { student: { name: 'Demo' }, current: membership, history: [] } : path.endsWith('profile') ? { points, progress: [] } : { exercises: [], notebooks: [] } }) }));
it('links persisted source IDs within the selected detail tab without grouping lesson rows', () => {
  const page = (query: string) => renderToStaticMarkup(<MemoryRouter initialEntries={[`/student/profile?subject=cs&${query}`]}><ProfilePage /></MemoryRouter>);
  const practice = page('tab=practice');
  expect(practice).toContain('session=practice-1');
  expect(practice.match(/class="profile-result-row"/g)).toHaveLength(2);
  expect(practice).not.toContain('result=exercise');
  expect(page('')).toContain('result=exercise%3Asubmission-1');
  expect(practice).toContain('Xem lịch sử luyện tập');
});
