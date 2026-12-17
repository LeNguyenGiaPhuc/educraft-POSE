import { expect, it } from 'vitest';
import { studentPracticeHistoryPath, studentAssignedResultPath, studentNotebookResultPath, studentProgressPath } from '../../../../../frontend/src/features/student/studentNavigation';

it('round trips every progress filter through all saved result kinds with an allowlist', () => {
  const progressParams = new URLSearchParams('subject=cs&tab=notebooks&type=WRITTEN&lesson=l&activity=a&range=custom&start=2026-12-01&end=2026-12-03&page=2&redirect=https://outside.test')
  for (const path of [studentPracticeHistoryPath({ history: true, subjectId: 'cs', progressParams }), studentAssignedResultPath({ history: true, subjectId: 'cs', progressParams }), studentNotebookResultPath({ history: true, subjectId: 'cs', submissionId: 'n', progressParams })]) {
    const back = studentProgressPath(new URLSearchParams(path.split('?')[1]))
    const params = new URLSearchParams(back.split('?')[1])
    for (const key of ['subject','tab','type','lesson','activity','range','start','end','page']) expect(params.get(key)).toBe(progressParams.get(key))
    expect(params.get('class')).toBe('history')
    expect(back).not.toContain('outside.test')
  }
})

it('links to exact saved IDs with a bounded local return route', () => {
  const practice = studentPracticeHistoryPath({ subjectId: 'cs', sessionId: 'session', history: true, returnSubject: 'all' });
  const params = new URLSearchParams(practice.split('?')[1]);
  expect(practice).toMatch(/^\/student\/practice\?/);
  expect(params.get('session')).toBe('session');
  expect(params.get('view')).toBe('history');
  expect(params.get('class')).toBe('history');
  expect(studentProgressPath(params)).toBe('/student/profile?class=history');
  const assigned = studentAssignedResultPath({ subjectId: 'cs', submissionId: 'submission', history: false, returnSubject: 'cs-filter' });
  expect(new URLSearchParams(assigned.split('?')[1]).get('result')).toBe('exercise:submission');
  expect(studentProgressPath(new URLSearchParams(assigned.split('?')[1]))).toBe('/student/profile?subject=cs-filter');
});
it('never treats a supplied return value as a redirect destination', () => {
  expect(studentProgressPath(new URLSearchParams('returnSubject=https://outside.test&from=progress'))).toMatch(/^\/student\/profile\?/);
});

it('returns to the original progress class even after the review filter changed', () => {
  const params = new URLSearchParams('class=history&subject=other&from=progress&returnClass=current&returnSubject=original')
  expect(studentProgressPath(params)).toBe('/student/profile?subject=original')
})
