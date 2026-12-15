import { navigation } from '../data/navigation'

export function getPageTitle(pathname: string, search: string): string {
  const parts = pathname.split('/').filter(Boolean)
  const params = new URLSearchParams(search)
  let label = 'Trang chủ'

  if (pathname === '/login' || (pathname === '/' && params.get('login') === '1')) {
    label = 'Đăng nhập'
  } else {
    const role = parts[0]
    if (role === 'admin' || role === 'teacher' || role === 'student') {
      const section = navigation[role].find((item) => item.path === (parts[1] ?? ''))
      label = section?.label ?? 'Tổng quan'

      if (role === 'teacher' && parts[1] === 'classes' && parts[3] === 'subjects' && parts[4]) {
        const tab = parts[5] || params.get('tab') || 'lessons'
        const tabs: Record<string, string> = {
          lessons: 'Bài học & học liệu',
          activities: 'Hoạt động',
          submissions: 'Bài nộp & kết quả',
          students: 'Học sinh',
          statistics: 'Thống kê',
        }
        label = tabs[tab] ?? 'Bài học & học liệu'
      }

      if (role === 'student') {
        if (parts[1] === 'lessons') label = 'Bài học'
        if (parts[1] === 'activities' && params.get('view') === 'results') label = 'Kết quả học tập'
        if (parts[1] === 'practice' && (params.get('view') === 'history' || Boolean(params.get('session')))) label = 'Lịch sử tự ôn'
      }
    }
  }

  return `EduCraft | ${label}`
}
