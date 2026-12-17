import { beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../../../../../../backend/src/lib/prisma.js'
import { calendarRepository } from '../../../../../../backend/src/modules/teacher/calendar/calendar.repository.js'
import { ConflictError } from '../../../../../../backend/src/shared/errors/app-error.js'
import * as teacherSubjectPolicy from '../../../../../../backend/src/modules/teacher/access/teacher-subject.policy.js'

describe('calendarRepository.updateEventAtomically', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('rejects a stale update when the event changed after it was loaded', async () => {
    const existingUpdatedAt = new Date('2026-11-18T10:00:00.000Z')
    const mockTx = {
      scheduleEvent: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'event-1',
          classroom_subject_id: 'cs-1',
          lesson_id: null,
          activity_id: null,
          title: 'Current title',
          details: 'Current details',
          event_type: 'LESSON',
          starts_at: new Date('2026-11-20T08:00:00.000Z'),
          updated_at: existingUpdatedAt,
        }),
        update: vi.fn(),
      },
    }

    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback(mockTx))
    vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubjectForMutation').mockResolvedValue({} as any)

    await expect(calendarRepository.updateEventAtomically('teacher-1', 'event-1', {
      expectedUpdatedAt: '2026-11-18T09:00:00.000Z',
      title: 'Stale title',
    })).rejects.toThrow(ConflictError)

    expect(mockTx.scheduleEvent.update).not.toHaveBeenCalled()
  })

  it('rejects edits and deletion of system-managed exercise deadline events', async () => {
    const managedEvent = {
      id: 'event-1', classroom_subject_id: 'cs-1', source_key: 'exercise-deadline:activity-1',
      lesson_id: null, activity_id: 'activity-1', title: 'Bài tập', details: '', event_type: 'QUIZ',
      starts_at: new Date('2027-01-01T08:00:00.000Z'), updated_at: new Date('2026-11-18T10:00:00.000Z'),
    }
    const tx = {
      scheduleEvent: { findUnique: vi.fn().mockResolvedValue(managedEvent), update: vi.fn(), delete: vi.fn() },
      notification: { deleteMany: vi.fn() },
    }
    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback(tx))
    vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubjectForMutation').mockResolvedValue({} as any)

    await expect(calendarRepository.updateEventAtomically('teacher-1', 'event-1', { title: 'Đổi tên' }))
      .rejects.toThrow(ConflictError)
    await expect(calendarRepository.deleteEventAtomically('teacher-1', 'event-1'))
      .rejects.toThrow(ConflictError)
    expect(tx.scheduleEvent.update).not.toHaveBeenCalled()
    expect(tx.scheduleEvent.delete).not.toHaveBeenCalled()
  })
})

describe('manual calendar links', () => {
  beforeEach(() => vi.restoreAllMocks())

  it('rejects a draft activity link when creating an event', async () => {
    const tx = {
      activity: { findUnique: vi.fn().mockResolvedValue({ id: 'activity-1', classroom_subject_id: 'cs-1', status: 'DRAFT', published_at: null }) },
      scheduleEvent: { create: vi.fn() },
    }
    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback(tx))
    vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubjectForMutation').mockResolvedValue({} as any)
    await expect(calendarRepository.createEventAtomically('teacher-1', 'cs-1', {
      title: 'Kiểm tra', details: '', eventType: 'EXERCISE', startsAt: '2027-01-01T08:00:00.000Z', activityId: 'activity-1',
    })).rejects.toMatchObject({ statusCode: 400 })
    expect(tx.scheduleEvent.create).not.toHaveBeenCalled()
  })

  it('rechecks a linked lesson before publishing and sends no notification if it became draft', async () => {
    const tx = {
      lesson: { findUnique: vi.fn().mockResolvedValue({ id: 'lesson-1', classroom_subject_id: 'cs-1', status: 'DRAFT' }) },
      scheduleEvent: {
        findUnique: vi.fn().mockResolvedValue({ id: 'event-1', classroom_subject_id: 'cs-1', lesson_id: 'lesson-1', activity_id: null, source_key: null }),
        update: vi.fn(),
      },
      notification: { createMany: vi.fn() },
    }
    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback(tx))
    vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubjectForMutation').mockResolvedValue({} as any)
    await expect(calendarRepository.publishEventAtomically('teacher-1', 'event-1')).rejects.toMatchObject({ statusCode: 400 })
    expect(tx.scheduleEvent.update).not.toHaveBeenCalled()
    expect(tx.notification.createMany).not.toHaveBeenCalled()
  })

  it('allows a closed activity that was previously published', async () => {
    const tx = {
      activity: { findUnique: vi.fn().mockResolvedValue({ id: 'activity-1', classroom_subject_id: 'cs-1', status: 'CLOSED', published_at: new Date() }) },
      scheduleEvent: { create: vi.fn().mockResolvedValue({ id: 'event-1' }) },
    }
    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback(tx))
    vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubjectForMutation').mockResolvedValue({} as any)
    const result = await calendarRepository.createEventAtomically('teacher-1', 'cs-1', {
      title: 'Ôn tập', details: '', eventType: 'EXERCISE', startsAt: '2027-01-01T08:00:00.000Z', activityId: 'activity-1',
    })
    expect(result.id).toBe('event-1')
  })

  it('rejects updating a standalone event with a draft lesson link', async () => {
    const tx = {
      lesson: { findUnique: vi.fn().mockResolvedValue({ id: 'lesson-1', classroom_subject_id: 'cs-1', status: 'DRAFT' }) },
      scheduleEvent: {
        findUnique: vi.fn().mockResolvedValue({ id: 'event-1', classroom_subject_id: 'cs-1', lesson_id: null, activity_id: null, source_key: null }),
        update: vi.fn(),
      },
    }
    vi.spyOn(prisma, '$transaction').mockImplementation(async (callback: any) => callback(tx))
    vi.spyOn(teacherSubjectPolicy, 'requireAssignedSubjectForMutation').mockResolvedValue({} as any)
    await expect(calendarRepository.updateEventAtomically('teacher-1', 'event-1', { lessonId: 'lesson-1' }))
      .rejects.toMatchObject({ statusCode: 400 })
    expect(tx.scheduleEvent.update).not.toHaveBeenCalled()
  })
})
