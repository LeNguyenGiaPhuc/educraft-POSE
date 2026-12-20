import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router'
import { RoleLayout } from '../../../../frontend/src/components/RoleLayout'
import type { AppUser } from '../../../../frontend/src/lib/auth/app-session'

function renderRole(role: 'admin' | 'teacher' | 'student') {
  const user: AppUser = {
    role,
    email: `${role}@example.com`,
    name: 'Người dùng',
    initials: 'ND',
    context: 'Không gian học tập',
  }
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[`/${role}`]}>
      <Routes>
        <Route path={`/${role}`} element={<RoleLayout user={user} onSignOut={() => {}} />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('managed workspace shell', () => {
  it('provides a labelled collapse control and current navigation for Admin', () => {
    const html = renderRole('admin')
    expect(html).toContain('aria-label="Thu gọn thanh điều hướng"')
    expect(html).toContain('aria-current="page"')
    expect(html).toContain('class="app-shell role-admin managed-shell')
    expect(html).toContain('Danh mục môn học')
    expect(html).not.toContain('Môn học của lớp')
    expect(html).not.toContain('aria-label="Mở thông báo"')
    expect(html).not.toContain('aria-label="Mở trợ lý học tập"')
  })

  it('gives Student the shared managed shell without legacy demo copy', () => {
    const html = renderRole('student')
    expect(html).toContain('class="app-shell role-student managed-shell')
    expect(html).toContain('aria-label="Thu gọn thanh điều hướng"')
    expect(html).not.toContain('workspace-label')
    expect(html).toContain('aria-label="Mở thông báo"')
    expect(html).toContain('aria-label="Mở trợ lý học tập"')
    expect(html).not.toContain('Trợ lý AI & lịch sử')
    expect(html).not.toContain('Bản mô phỏng Student')
    expect(html).not.toContain('Giao diện mẫu')
  })

  it('keeps the Teacher shell focused by omitting redundant role and topbar badges', () => {
    const html = renderRole('teacher')
    expect(html).not.toContain('workspace-label')
    expect(html).not.toContain('topbar-avatar')
    expect(html).toContain('class="sidebar-user"')
    expect(html).not.toContain('aria-label="Mở thông báo"')
    expect(html).not.toContain('aria-label="Mở trợ lý học tập"')
  })
})
