import type { AppUser } from '../lib/auth/app-session'

export const demoAccounts: AppUser[] = [

  { role: 'admin', email: 'admin@demo.educraft', name: 'Quản trị viên', initials: 'QT', context: 'Quản lý hệ thống' },
  { role: 'teacher', email: 'teacher@demo.educraft', name: 'Cô Nguyễn Minh Anh', initials: 'MA', context: 'Giáo viên Lịch sử' },
  { role: 'student', email: 'student@demo.educraft', name: 'Lê Gia Phúc', initials: 'GP', context: 'Học sinh lớp 11A2' },
]
