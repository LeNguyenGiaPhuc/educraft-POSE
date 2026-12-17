import { expect, it } from 'vitest'
import type { StudentProfile, StudentResults } from '../../../../../../frontend/src/lib/api/student'
import { readProgressFilters, filterProfilePoints, filterProfileNotebooks, inProgressDateRange, paginateProgress, latestChartEntries } from '../../../../../../frontend/src/features/student/profile/profileHelpers'

const points = [
  { id: 'a', classroom_subject_id: 's', lesson_id: 'l', stream: 'ASSIGNED', occurred_at: '2026-12-02T17:00:00Z', exerciseSubmission: { activity: { exercise_type: 'QUIZ' } } },
  { id: 'b', classroom_subject_id: 's', lesson_id: 'other', stream: 'SELF_PRACTICE', occurred_at: '2026-12-03T16:59:59Z', practiceSession: { exercise_type: 'WRITTEN' } },
  { id: 'c', classroom_subject_id: 'other', lesson_id: 'l', stream: 'ASSIGNED', occurred_at: '2026-12-03T17:00:00Z' },
] as StudentProfile['points']

it('filters notebook activities by their actual activity_id and review date, never by title or submission date', () => {
  const notebooks = ['n1','n2'].map((id) => ({ id, submitted_at: '2026-11-01', period: { activity: { activity_id: id, activity: { title: 'Same title', classroom_subject_id: 's' } } }, assessment: { reviewed_at: '2026-12-02T17:00:00Z' } })) as StudentResults['notebooks']
  const filters = readProgressFilters(new URLSearchParams('tab=notebooks&activity=n2&range=custom&start=2026-12-03&end=2026-12-03'))
  expect(filterProfileNotebooks(notebooks, 's', filters).map(item => item.id)).toEqual(['n2'])
  expect(filterProfileNotebooks(notebooks, 'other', filters)).toEqual([])
})

it('validates URL values and intersects subject, tab, lesson, type and dates', () => {
  const filters = readProgressFilters(new URLSearchParams('tab=assigned&type=QUIZ&lesson=l&range=custom&start=2026-12-03&end=2026-12-03&page=2'))
  expect(filterProfilePoints(points, 's', filters).map(p => p.id)).toEqual(['a'])
  expect(readProgressFilters(new URLSearchParams('tab=oops&type=oops&range=oops&page=-4'))).toMatchObject({ tab: 'assigned', type: 'all', range: 'all', page: 1 })
  expect(readProgressFilters(new URLSearchParams('page=Infinity&start=2026-02-30'))).toMatchObject({ page: 1, start: '' })
})
it('includes complete Vietnam dates and reports reversed/incomplete ranges', () => {
  const f = readProgressFilters(new URLSearchParams('range=custom&start=2026-12-03&end=2026-12-03'))
  expect(inProgressDateRange('2026-12-02T16:59:59Z', f)).toBe(false)
  expect(inProgressDateRange('2026-12-02T17:00:00Z', f)).toBe(true)
  expect(inProgressDateRange('2026-12-03T16:59:59.999Z', f)).toBe(true)
  expect(inProgressDateRange('2026-12-03T17:00:00Z', f)).toBe(false)
  expect(inProgressDateRange('2026-11-26T17:00:00Z', { ...f, range: '7' }, new Date('2026-12-03T05:00:00Z'))).toBe(true)
  expect(inProgressDateRange('2026-11-26T16:59:59Z', { ...f, range: '7' }, new Date('2026-12-03T05:00:00Z'))).toBe(false)
  expect(readProgressFilters(new URLSearchParams('range=custom&start=2026-12-04&end=2026-12-03')).error).toBeTruthy()
  expect(readProgressFilters(new URLSearchParams('range=custom')).error).toBeTruthy()
})
it('bounds pages to ten rows and chart to latest ten with stable time/ID ordering', () => {
  expect(paginateProgress(Array.from({ length: 23 }, (_, i) => i), 99)).toMatchObject({ page: 3, pages: 3, items: [20,21,22] })
  expect(paginateProgress([], 99)).toMatchObject({ page: 1, pages: 1, items: [] })
  const entries = Array.from({ length: 12 }, (_, i) => ({ id: String(i).padStart(2, '0'), occurredAt: '2026-12-01' }))
  expect(latestChartEntries(entries).map(p => p.id)).toEqual(entries.slice(2).map(p => p.id))
  expect(latestChartEntries([])).toEqual([])
  expect(latestChartEntries(entries.slice(0,1))).toHaveLength(1)
})
