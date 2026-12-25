import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { LandingPage } from '../../../../frontend/src/pages/LandingPage'

describe('LandingPage', () => {
  it('keeps one entry point and includes the complete login form', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <LandingPage onApiSignIn={async () => {}} onGoogleSignIn={async () => {}} />
      </MemoryRouter>,
    )

    expect(html).toContain('class="landing-login-trigger"')
    expect(html).toContain('class="landing-login-dialog"')
    expect(html).toContain('id="login-title"')
    expect(html).toContain('Tên đăng nhập')
    expect(html).toContain('Mật khẩu')
    expect(html).not.toContain('Bắt đầu với EduCraft')
    expect(html).not.toContain('Khám phá hành trình')
    expect(html).not.toContain('Vào ứng dụng')
    expect(html).not.toContain('href="/login"')
    expect(html).toContain('id="landing-title"')
    expect(html).not.toContain('Chuẩn bị bài học')
    expect(html).not.toContain('Từ một ý tưởng')
    expect(html).not.toContain('Ba góc nhìn.')
    expect(html).not.toContain('Sẵn sàng viết tiếp')
    expect(html).not.toContain('<footer')
  })
})
