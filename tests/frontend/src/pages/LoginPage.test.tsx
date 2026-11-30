import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { LoginForm } from '../../../../frontend/src/pages/LoginForm'

describe('LoginForm', () => {
  it('renders the complete sign-in form without the former standalone page', () => {
    const html = renderToStaticMarkup(<LoginForm onApiSignIn={async () => {}} />)

    expect(html).toContain('class="auth-card"')
    expect(html).toContain('id="login-title"')
    expect(html).not.toContain('auth-story')
    expect(html).toContain('<form')
    expect(html).toContain('class="ec-field')
    expect(html).toContain('class="ec-action ec-action-primary auth-submit"')
    expect(html).toContain('class="ec-action-mark ec-action-mark-custom"')
    expect(html).toContain('aria-label="Hiện mật khẩu"')
    expect(html).not.toContain('auth-mobile-brand')
    expect(html).not.toContain('Admin và Teacher dùng phiên backend')
  })

  it('keeps all three existing demo account shortcuts', () => {
    const html = renderToStaticMarkup(<LoginForm onApiSignIn={async () => {}} />)

    expect(html).toContain('Quản trị viên')
    expect(html).toContain('Giáo viên')
    expect(html).toContain('Học sinh')
    expect(html).toContain('admin@demo.educraft')
    expect(html).toContain('teacher@demo.educraft')
    expect(html).toContain('student@demo.educraft')
    expect(html).toContain('Chọn tài khoản để điền sẵn. Mật khẩu mẫu: demo123.')
    expect(html).not.toContain('backend')
    expect(html).not.toContain('Bản mô phỏng Student')
  })
})
