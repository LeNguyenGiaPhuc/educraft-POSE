import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { LoginForm } from '../../../../frontend/src/pages/LoginForm'

describe('LoginForm', () => {
  it('renders the complete sign-in form without the former standalone page', () => {
    const html = renderToStaticMarkup(<LoginForm onApiSignIn={async () => {}} onGoogleSignIn={async () => {}} />)

    expect(html).toContain('class="auth-card"')
    expect(html).toContain('id="login-title"')
    expect(html).not.toContain('auth-story')
    expect(html).toContain('<form')
    expect(html).toContain('class="ec-field')
    expect(html).toContain('class="ec-action ec-action-primary auth-submit"')
    expect(html).toContain('class="ec-action-mark ec-action-mark-custom"')
    expect(html).toContain('aria-label="Hiện mật khẩu"')
    expect(html).toContain('class="auth-google-login"')
    expect(html.indexOf('class="auth-google-login"')).toBeGreaterThan(html.indexOf('</form>'))
    expect(html).not.toContain('auth-mobile-brand')
    expect(html).not.toContain('Admin và Teacher dùng phiên backend')
  })

  it('does not show demo account shortcuts or passwords', () => {
    const html = renderToStaticMarkup(<LoginForm onApiSignIn={async () => {}} onGoogleSignIn={async () => {}} />)

    expect(html).not.toContain('auth-demo-accounts')
    expect(html).not.toContain('Thử với tài khoản mẫu')
    expect(html).not.toContain('demo123')
    expect(html).not.toContain('backend')
    expect(html).not.toContain('Bản mô phỏng Student')
  })
})
