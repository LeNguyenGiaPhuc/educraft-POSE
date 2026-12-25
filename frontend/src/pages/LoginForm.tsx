import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, Eye, EyeOff } from 'lucide-react'
import { ConnectedAction } from '../design-system/ConnectedAction'
import { Feedback } from '../design-system/Feedback'
import { Field } from '../design-system/Field'
import { ApiError } from '../lib/api/client'
import { validateLoginCredentials, type LoginValidationErrors } from '../lib/auth/loginValidation'

type Props = {
  onApiSignIn: (username: string, password: string) => Promise<void>
  onGoogleSignIn: (credential: string) => Promise<void>
  isOpen?: boolean
}

type GoogleIdentity = {
  accounts: {
    id: {
      initialize: (options: { client_id: string; callback: (response: { credential: string }) => void }) => void
      renderButton: (element: HTMLElement, options: { theme: string; size: string; width: number; text: string; shape: string; locale: string }) => void
    }
  }
}

declare global {
  interface Window { google?: GoogleIdentity }
}

const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim()

export function LoginForm({ onApiSignIn, onGoogleSignIn, isOpen = true }: Props) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<LoginValidationErrors>({})
  const [formError, setFormError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const googleButtonRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!googleClientId || !isOpen) return
    let active = true
    let initialized = false
    let renderedWidth = 0
    const render = () => {
      if (!active || !googleButtonRef.current || !window.google) return
      const width = Math.min(400, Math.floor(googleButtonRef.current.clientWidth))
      if (width < 200 || width === renderedWidth) return
      if (!initialized) {
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          callback: ({ credential }) => {
            if (!active) return
            setFormError('')
            setIsSubmitting(true)
            void onGoogleSignIn(credential).catch((error: unknown) => {
              if (active) setFormError(error instanceof ApiError ? error.message : 'Đăng nhập Google không thành công. Vui lòng thử lại.')
            }).finally(() => {
              setIsSubmitting(false)
            })
          },
        })
        initialized = true
      }
      googleButtonRef.current.replaceChildren()
      window.google.accounts.id.renderButton(googleButtonRef.current, {
        theme: 'outline', size: 'large', width, text: 'signin_with', shape: 'rectangular', locale: 'vi',
      })
      renderedWidth = width
    }

    const resizeObserver = new ResizeObserver(render)
    if (googleButtonRef.current) resizeObserver.observe(googleButtonRef.current)
    const script = document.querySelector<HTMLScriptElement>('script[data-google-identity]') ?? document.createElement('script')
    const handleScriptError = () => {
      if (active) setFormError('Không tải được nút đăng nhập Google. Vui lòng thử lại sau.')
      script.remove()
    }
    if (window.google) render()
    else script.addEventListener('load', render)
    script.addEventListener('error', handleScriptError)
    if (!script.isConnected) {
      script.src = 'https://accounts.google.com/gsi/client'
      script.async = true
      script.dataset.googleIdentity = 'true'
      document.head.appendChild(script)
    }
    return () => {
      active = false
      resizeObserver.disconnect()
      script.removeEventListener('load', render)
      script.removeEventListener('error', handleScriptError)
    }
  }, [isOpen, onGoogleSignIn])

  function clearError(field: keyof LoginValidationErrors) {
    setFieldErrors((current) => ({ ...current, [field]: undefined }))
    setFormError('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const validationErrors = validateLoginCredentials(username, password)
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors)
      setFormError('')
      return
    }

    setIsSubmitting(true)
    try {
      await onApiSignIn(username.trim(), password)
      setFieldErrors({})
      setFormError('')
    } catch (caughtError) {
      const message = caughtError instanceof ApiError
        ? caughtError.message
        : 'Đăng nhập không thành công. Hãy kiểm tra kết nối và thử lại.'
      setFormError(message)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="auth-card">
      <h2 id="login-title">Chào mừng trở lại.</h2>
      <p className="auth-intro">Đăng nhập để tiếp tục không gian học tập của bạn.</p>

      <form onSubmit={submit} noValidate>
        <Field
          id="username"
          label="Tên đăng nhập hoặc email"
          autoComplete="username"
          placeholder="Nhập tên đăng nhập hoặc email đã lưu"
          value={username}
          error={fieldErrors.username}
          disabled={isSubmitting}
          required
          onChange={(event) => {
            setUsername(event.target.value)
            clearError('username')
          }}
        />

        <div className="auth-password-field">
          <Field
            id="password"
            label="Mật khẩu"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            placeholder="Nhập mật khẩu"
            value={password}
            error={fieldErrors.password}
            disabled={isSubmitting}
            required
            onChange={(event) => {
              setPassword(event.target.value)
              clearError('password')
            }}
          >
            <button
              className="auth-password-toggle"
              type="button"
              aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              disabled={isSubmitting}
              onClick={() => setShowPassword((visible) => !visible)}
            >
              {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
          </Field>
        </div>

        {formError && <Feedback kind="error">{formError}</Feedback>}

        <ConnectedAction className="auth-submit" type="submit" loading={isSubmitting} markIcon={<ArrowRight size={17} />}>
          {isSubmitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
        </ConnectedAction>
      </form>
      <div className="auth-google-login">
        <div className="auth-login-divider">hoặc</div>
        {googleClientId ? (
          <div ref={googleButtonRef} className="auth-google-button" />
        ) : (
          <>
            <button className="auth-google-unavailable" type="button" disabled aria-describedby="google-login-status">
              Đăng nhập bằng Google
            </button>
            <p className="auth-google-status" id="google-login-status">Google Auth chưa được cấu hình trên máy này.</p>
          </>
        )}
      </div>
    </div>
  )
}
