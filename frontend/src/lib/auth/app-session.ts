import { authApi, type ApiUser } from '../api/auth'
export type Role = 'admin' | 'teacher' | 'student'

export type AppUser = {
  role: Role
  email: string
  name: string
  initials: string
  context: string
}

function toAppUser(apiUser: ApiUser): AppUser {
  const initials = apiUser.fullName
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()

  return {
    role: apiUser.role.toLowerCase() as Role,
    email: apiUser.username,
    name: apiUser.fullName,
    initials: initials || 'EC',
    context: apiUser.role === 'ADMIN' ? 'Quản lý hệ thống' : apiUser.role === 'TEACHER' ? 'Giáo viên' : 'Học sinh',
  }
}

export async function resolveInitialSession(): Promise<AppUser | null> {
  try {
    const apiUser = await authApi.me()
    return toAppUser(apiUser)
  } catch {
    return null
  }
}

export async function loginWithBackend(username: string, password: string): Promise<AppUser> {
  const apiUser = await authApi.login(username, password)
  return toAppUser(apiUser)
}

export async function loginWithGoogle(credential: string): Promise<AppUser> {
  const apiUser = await authApi.loginWithGoogle(credential)
  return toAppUser(apiUser)
}
