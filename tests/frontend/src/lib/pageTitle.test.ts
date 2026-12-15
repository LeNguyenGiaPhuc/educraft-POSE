import { describe, expect, it } from 'vitest'
import { getPageTitle } from '../../../../frontend/src/lib/pageTitle'

describe('browser page title', () => {
  it.each([
    ['/', '', 'Trang chủ'],
    ['/', '?login=1', 'Đăng nhập'],
    ['/login', '', 'Đăng nhập'],
    ['/admin', '', 'Tổng quan'],
    ['/admin/accounts', '', 'Tài khoản'],
    ['/admin/classrooms', '', 'Lớp học'],
    ['/teacher/ai-summary', '', 'Chủ đề hỏi AI'],
    ['/teacher/classes/c/subjects/s', '?tab=statistics', 'Thống kê'],
    ['/teacher/classes/c/subjects/s', '?tab=students', 'Học sinh'],
    ['/teacher/classes/c/subjects/s/lessons/l', '', 'Bài học & học liệu'],
    ['/teacher/classes/c/subjects/s/activities/a', '', 'Hoạt động'],
    ['/student/lessons/l', '', 'Bài học'],
    ['/student/profile', '?class=history', 'Tiến độ học tập'],
    ['/student/activities', '?view=results', 'Kết quả học tập'],
    ['/student/practice', '?view=history', 'Lịch sử tự ôn'],
    ['/student/practice', '?session=saved-session', 'Lịch sử tự ôn'],
    ['/student/practice', '?session=', 'Tự ôn tập'],
    ['/student/calendar', '', 'Lịch'],
    ['/unknown', '', 'Trang chủ'],
  ])('matches %s%s', (path, search, label) => {
    expect(getPageTitle(path, search)).toBe(`EduCraft | ${label}`)
  })
})
