import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  me: vi.fn(),
  login: vi.fn(),
}))

vi.mock('../../../../../frontend/src/lib/api/auth', () => ({
  authApi: {
    me: mocks.me,
    login: mocks.login,
  },
}))

import { loginWithBackend, resolveInitialSession } from '../../../../../frontend/src/lib/auth/app-session'

afterEach(() => {
  vi.clearAllMocks()
})

describe('app session', () => {
  it('uses the authenticated backend teacher session', async () => {
    mocks.me.mockResolvedValue({
      id: 'teacher-id',
      username: 'teacher@example.com',
      fullName: 'Teacher Example',
      role: 'TEACHER',
      contact: null,
      mustChangePassword: false,
    })

    await expect(resolveInitialSession()).resolves.toEqual(expect.objectContaining({
      role: 'teacher',
      email: 'teacher@example.com',
    }))
  })

  it('returns no session when backend auth is unavailable', async () => {
    mocks.me.mockRejectedValue(new Error('backend unavailable'))

    await expect(resolveInitialSession()).resolves.toBeNull()
  })

  it('maps a successful backend login to the app user', async () => {
    mocks.login.mockResolvedValue({
      id: 'admin-id',
      username: 'admin@example.com',
      fullName: 'Admin Example',
      role: 'ADMIN',
      contact: null,
      mustChangePassword: false,
    })

    await expect(loginWithBackend('admin@example.com', 'secret')).resolves.toEqual(expect.objectContaining({
      role: 'admin',
      email: 'admin@example.com',
    }))
  })
})
