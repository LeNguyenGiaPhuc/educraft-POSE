import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { ArrowRight, KeyRound, LogOut, Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react'
import { NavLink, Outlet, useLocation } from 'react-router'
import type { AppUser } from '../lib/auth/app-session'
import { teacherWorkspaceApi } from '../lib/api/teacher/workspace'
import type { TeacherClassroomSubjectContext } from '../lib/api/teacher/types'
import { navigation, roleNames } from '../data/navigation'
import { ChangePasswordDialog } from './ChangePasswordDialog'
import logomark from '../assets/educraft/brand/logomark.svg'
import { StudentNotificationBell } from '../features/student/notifications/StudentNotificationBell'
import { StudentAssistantDrawer } from '../features/student/assistant/StudentAssistantDrawer'
import { StudentSourceDialog } from '../features/student/sources/StudentSourceDialog'

type Props = { user: AppUser; onSignOut: () => void }

export function RoleLayout({ user, onSignOut }: Props) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const sidebarRef = useRef<HTMLElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  const [isPasswordDialogOpen, setIsPasswordDialogOpen] = useState(false)
  const { pathname, search } = useLocation()
  const items = navigation[user.role]
  const current = items.find((item) => {
    const basePath = `/${user.role}${item.path ? `/${item.path}` : ''}`
    const isExactPath = pathname === basePath
    const isNestedPath = item.path !== '' && pathname.startsWith(`${basePath}/`)
    const isStudentLesson = user.role === 'student' && item.path === 'subjects' && pathname.startsWith('/student/lessons/')
    const isTeacherClassDetail = user.role === 'teacher' && item.path === 'classes' && pathname.startsWith('/teacher/classes/')
    return isExactPath || isNestedPath || isStudentLesson || isTeacherClassDetail
  }) ?? items[0]
  const [teacherContext, setTeacherContext] = useState<TeacherClassroomSubjectContext | null>(null)
  const teacherSubjectId = user.role === 'teacher' ? pathname.split('/')[5] : ''

  useEffect(() => {
    if (user.role !== 'teacher' || !teacherSubjectId) return

    let cancelled = false
    teacherWorkspaceApi.getClassroomSubject(teacherSubjectId)
      .then((context) => {
        if (!cancelled) setTeacherContext(context)
      })
      .catch(() => {
        if (!cancelled) setTeacherContext(null)
      })

    return () => {
      cancelled = true
    }
  }, [teacherSubjectId, user.role])
  const visibleTeacherContext = teacherContext?.classroomSubjectId === teacherSubjectId ? teacherContext : null
  const studentParams = user.role === 'student' ? new URLSearchParams(search) : null
  const scenario = studentParams?.get('scenario') ?? null
  const isViewingHistory = scenario === 'history-only' || studentParams?.get('class') === 'history'
  const scenarioQuery = scenario === 'unassigned' || scenario === 'history-only' ? `?scenario=${scenario}` : isViewingHistory ? '?class=history' : ''
  const userContext = user.role === 'student' && scenario === 'unassigned'
    ? 'Chưa được xếp lớp'
    : user.role === 'student' && isViewingHistory ? 'Lớp đã học · chỉ đọc' : user.context

  const isManagedWorkspace = user.role === 'admin' || user.role === 'teacher' || user.role === 'student'

  useEffect(() => {
    if (!isManagedWorkspace || !menuOpen) return
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : menuButtonRef.current
    sidebarRef.current?.querySelector<HTMLButtonElement>('.mobile-close')?.focus()
    return () => previousFocus?.focus()
  }, [isManagedWorkspace, menuOpen])

  function handleDrawerKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (!isManagedWorkspace || !menuOpen) return
    if (event.key === 'Escape') {
      event.preventDefault()
      setMenuOpen(false)
    }
    if (event.key !== 'Tab') return
    const controls = Array.from(sidebarRef.current?.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)') ?? [])
      .filter((control) => control.offsetParent !== null)
    if (!controls.length) return
    const first = controls[0]
    const last = controls[controls.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  useEffect(() => {
    if (isManagedWorkspace) window.scrollTo(0, 0)
  }, [isManagedWorkspace, pathname])

  return (
    <div className={`app-shell role-${user.role}${isManagedWorkspace ? ` managed-shell${sidebarCollapsed ? ' sidebar-collapsed' : ''}` : ''}`}>
      {menuOpen && <button type="button" className="mobile-overlay" aria-label="Đóng menu" onClick={() => setMenuOpen(false)} />}
      <aside ref={sidebarRef} onKeyDown={handleDrawerKeyDown} aria-label={isManagedWorkspace ? `Không gian ${roleNames[user.role]}` : undefined} className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
        <div className="brand-row">
          <NavLink to={`/${user.role}${scenarioQuery}`} className="brand" onClick={() => setMenuOpen(false)}>
            {isManagedWorkspace ? <img className="managed-logomark" src={logomark} alt="" /> : <span className="brand-mark">e<span>.</span></span>}<span>educraft<small>LEARNING SPACE</small></span>
          </NavLink>
          <button type="button" className="icon-button mobile-close" aria-label="Đóng menu" onClick={() => setMenuOpen(false)}><X size={20} /></button>
          {isManagedWorkspace && <button type="button" className="icon-button sidebar-collapse" aria-label={sidebarCollapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'} aria-expanded={!sidebarCollapsed} onClick={() => setSidebarCollapsed(!sidebarCollapsed)}>{sidebarCollapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}</button>}
        </div>
        <p className="nav-caption">KHÔNG GIAN LÀM VIỆC</p>
        <nav className="main-nav" aria-label={`Điều hướng ${roleNames[user.role]}`}>
          {items.map(({ path, label, icon: Icon }) => (
            <NavLink
              key={path}
              to={`/${user.role}${path ? `/${path}` : ''}${scenarioQuery}`}
              end={path === ''}
              title={isManagedWorkspace && sidebarCollapsed ? label : undefined}
              aria-label={isManagedWorkspace && sidebarCollapsed ? label : undefined}
              onClick={() => setMenuOpen(false)}
              className={({ isActive }) => {
                const isStudentLesson = user.role === 'student' && path === 'subjects' && pathname.startsWith('/student/lessons/')
                return `nav-link ${isActive || isStudentLesson ? 'active' : ''}`
              }}
            ><Icon size={18} strokeWidth={1.9} /><span>{label}</span>{path === '' && <ArrowRight className="nav-end" size={15} />}</NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          {isManagedWorkspace && <button type="button" className="account-password-link" aria-label="Đổi mật khẩu" title="Đổi mật khẩu" onClick={() => setIsPasswordDialogOpen(true)}><KeyRound size={18} /> <span>Đổi mật khẩu</span></button>}
          <div className="sidebar-user"><span className="avatar">{user.initials}</span><span className="user-copy"><strong>{user.name}</strong><small>{userContext}</small></span><button type="button" className="icon-button logout" onClick={onSignOut} title="Đăng xuất" aria-label="Đăng xuất"><LogOut size={18} /></button></div>
        </div>
      </aside>
      <div className="app-main">
        <header className="topbar">
          <button ref={menuButtonRef} type="button" className="icon-button mobile-menu" aria-label="Mở menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu size={22} /></button>
          <div className="breadcrumb"><span>Không gian học tập</span><span className="slash">/</span><strong>{current.label}{visibleTeacherContext && ` / ${visibleTeacherContext.classroomName} · ${visibleTeacherContext.subjectName}`}</strong></div>
          {user.role === 'student' && <StudentNotificationBell />}
        </header>
        <main className="content"><div className="ec-route-stage" key={pathname}><Outlet /></div></main>
      </div>
      {isManagedWorkspace && <ChangePasswordDialog isOpen={isPasswordDialogOpen} onClose={() => setIsPasswordDialogOpen(false)} />}
      {user.role === 'student' && <StudentAssistantDrawer />}
      {user.role === 'student' && <StudentSourceDialog />}
    </div>
  )
}
