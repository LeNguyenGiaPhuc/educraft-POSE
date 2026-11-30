import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { AdminOverviewContent, AdminOverviewError, AdminOverviewPage } from '../../../../../../frontend/src/features/admin/overview/AdminOverviewPage'
import type { AdminDashboardSummary } from '../../../../../../frontend/src/lib/api/adminDashboard'

const emptySummary: AdminDashboardSummary = {
  accounts: { activeTeachers: 0, activeStudents: 0, inactiveAccounts: 0 },
  classrooms: { active: 0, archived: 0 },
  subjects: { active: 0, inactive: 0 },
  unassignedActiveSubjects: 0,
}

function renderContent(summary: AdminDashboardSummary) {
  return renderToStaticMarkup(<MemoryRouter><AdminOverviewContent summary={summary} /></MemoryRouter>)
}

describe('Admin overview', () => {
  it('keeps the page identity visible while data is loading', () => {
    const html = renderToStaticMarkup(<MemoryRouter><AdminOverviewPage /></MemoryRouter>)
    expect(html).toContain('Không gian quản trị')
    expect(html).toContain('Đang tải tổng quan')
  })

  it('shows real zero values and a clear no-action state', () => {
    const html = renderContent(emptySummary)
    expect(html).toContain('0</strong>')
    expect(html).toContain('Chưa có việc cần xử lý')
    expect(html).toContain('href="/admin/classrooms"')
    expect(html).toContain('href="/admin/accounts"')
    expect(html).toContain('href="/admin/subjects"')
  })

  it('formats large totals and sends unassigned class subjects to class management', () => {
    const summary: AdminDashboardSummary = {
      accounts: { activeTeachers: 12345, activeStudents: 40000, inactiveAccounts: 8 },
      classrooms: { active: 1200, archived: 35 },
      subjects: { active: 42, inactive: 3 },
      unassignedActiveSubjects: 7,
    }
    const html = renderContent(summary)
    expect(html).toContain('1.200')
    expect(html).toContain('12.345')
    expect(html).toContain('Phân công còn thiếu')
    expect(html).toContain('7 lớp–môn')
    expect(html).toMatch(/<a class="admin-overview-attention-item" href="\/admin\/classrooms"[^>]*>[\s\S]*?Phân công còn thiếu/)
    expect(html).not.toContain('Bổ sung giáo viên chuyên môn cho các lớp đang học.')
  })

  it('explains unavailable data and offers retry without inventing metrics', () => {
    const html = renderToStaticMarkup(<AdminOverviewError message="Dịch vụ tạm thời không khả dụng." onRetry={() => {}} />)
    expect(html).toContain('role="alert"')
    expect(html).toContain('Dịch vụ tạm thời không khả dụng.')
    expect(html).toContain('Thử lại')
    expect(html).not.toContain('0</strong>')
  })
})
