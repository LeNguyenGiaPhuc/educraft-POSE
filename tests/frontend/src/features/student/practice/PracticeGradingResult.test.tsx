import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { PracticeGradingResult } from '../../../../../../frontend/src/features/student/practice/PracticeGradingResult';

const base = { id: 's1', exerciseType: 'WRITTEN' as const, difficulty: 'BASIC', questionCount: 1, submittedAt: '2026-11-30T10:00:00Z', completedAt: null, totalScore: null, questions: [{ id: 'q1', prompt: 'Câu hỏi', options: null, lesson: { id: 'l1', title: 'Bài 1' }, maxPoints: 5, answer: 'Bài làm', earnedPoints: null, feedback: null, gradingStatus: 'PENDING' as const, citations: [] }] };

describe('PracticeGradingResult', () => {
  it('renders durable pending and failed states', () => {
    expect(renderToStaticMarkup(<MemoryRouter><PracticeGradingResult session={{ ...base, status: 'PENDING' }} onRetry={() => {}} /></MemoryRouter>)).toContain('AI đang chấm bài');
    const failed = renderToStaticMarkup(<MemoryRouter><PracticeGradingResult session={{ ...base, status: 'FAILED' }} onRetry={() => {}} /></MemoryRouter>);
    expect(failed.match(/Chấm lại bằng AI/g)?.length).toBe(1);
    expect(failed).toContain('Bài làm');
  });

  it('renders graded feedback and citations without hidden answer keys', () => {
    const markup = renderToStaticMarkup(<MemoryRouter><PracticeGradingResult session={{ ...base, status: 'GRADED', completedAt: '2026-11-30T10:01:00Z', totalScore: 4, questions: [{ ...base.questions[0], earnedPoints: 4, feedback: 'Đúng ý', gradingStatus: 'GRADED', citations: [{ segmentId: 'seg-1', excerpt: 'Nguồn', position: 'Trang 1' }] }] }} onRetry={() => {}} /></MemoryRouter>);
    expect(markup).toContain('4 / 5');
    expect(markup).toContain('Đúng ý');
    expect(markup).toContain('Trang 1');
    expect(markup).toContain('citation=seg-1');
    expect(markup).not.toContain('answer_key');
    expect(markup).not.toContain('marking_criteria');
  });
});

it('reviews quiz options and correctness without calling it AI grading', () => {
  const html = renderToStaticMarkup(<MemoryRouter><PracticeGradingResult session={{ ...base, status: 'GRADED', exerciseType: 'QUIZ', totalScore: 0, questions: [{ ...base.questions[0], options: ['A', 'B'], answer: 'A', correctAnswer: 'B', earnedPoints: 0, gradingStatus: 'GRADED' }] }} onRetry={() => {}} /></MemoryRouter>);
  expect(html).toContain('Đáp án đúng');
  expect(html).toContain('Chưa đúng');
  expect(html).not.toContain('chấm AI');
});
it('keeps historical failed written review read-only', () => {
  const html = renderToStaticMarkup(<MemoryRouter><PracticeGradingResult session={{ ...base, status: 'FAILED', canRetry: false }} onRetry={() => {}} /></MemoryRouter>);
  expect(html).not.toContain('Chấm lại bằng AI');
});
