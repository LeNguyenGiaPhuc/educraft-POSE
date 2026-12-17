import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';
import { PracticeHistoryListView } from '../../../../../../frontend/src/features/student/practice/PracticeHistory';

const row = { id: 's', classroomSubjectId: 'cs', subjectName: 'Lịch sử', classroom: { id: 'c', name: '11A', academicYear: '2026-2027' }, exerciseType: 'QUIZ' as const, difficulty: 'BASIC', questionCount: 2, status: 'GRADED' as const, submittedAt: '2026-12-01T00:00:00Z', completedAt: null, totalScore: 4, maxPoints: 5, lessons: [{ id: 'l', title: 'Bài học' }] };
const callbacks = { onMore() {}, onRetry() {}, openPath: (id: string) => `/student/practice?view=history&session=${id}` };
it('distinguishes quiz and written history and does not show a zero for pending/failed work', () => {
  const html = renderToStaticMarkup(<MemoryRouter><PracticeHistoryListView {...callbacks} items={[row, { ...row, id: 'written', exerciseType: 'WRITTEN', status: 'FAILED', totalScore: null }]} loading={false} error="" nextCursor={null} /></MemoryRouter>);
  for (const text of ['Trắc nghiệm', 'Tự luận ngắn', '11A', 'Bài học', 'Chấm gặp lỗi', 'session=written']) expect(html).toContain(text);
  expect(html).not.toContain('0/5');
});
it('keeps request errors distinct from empty history and exposes load-more only with a cursor', () => {
  const error = renderToStaticMarkup(<MemoryRouter><PracticeHistoryListView {...callbacks} items={[]} loading={false} error="Không tải được lịch sử" nextCursor={null} /></MemoryRouter>);
  expect(error).toContain('Không tải được lịch sử');
  expect(error).not.toContain('Chưa có bài tự ôn');
  const page = renderToStaticMarkup(<MemoryRouter><PracticeHistoryListView {...callbacks} items={[row]} loading={false} error="" nextCursor="next" /></MemoryRouter>);
  expect(page).toContain('Tải thêm');
});
it('does not show an incorrect zero count while history is loading', () => {
  const html = renderToStaticMarkup(<MemoryRouter><PracticeHistoryListView {...callbacks} items={[]} loading error="" nextCursor={null} /></MemoryRouter>);
  expect(html).toContain('Đang tải lịch sử tự ôn');
  expect(html).not.toContain('0 bài đang hiển thị');
});
