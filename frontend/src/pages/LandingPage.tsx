import { ArrowUpRight, BookOpen, Check, Sparkles, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link, useSearchParams } from 'react-router'
import logomark from '../assets/educraft/brand/logomark.svg'
import wordmark from '../assets/educraft/brand/wordmark.svg'
import heroArt from '../assets/educraft/illustrations/landing-classroom.png'
import teacherArt from '../assets/educraft/illustrations/teacher-overview.webp'
import studentArt from '../assets/educraft/illustrations/student-overview.webp'
import adminArt from '../assets/educraft/illustrations/admin-overview.webp'
import { LoginForm } from './LoginForm'
import './landing.css'

const chapters = [
  {
    number: '01',
    role: 'Giáo viên',
    title: 'Có thêm thời gian cho điều quan trọng nhất: dạy học.',
    description: 'Tổ chức lớp, công bố học liệu, giao hoạt động và xem lại kết quả học sinh trong một không gian.',
    image: teacherArt,
    className: 'teacher',
  },
  {
    number: '02',
    role: 'Học sinh',
    title: 'Mỗi câu hỏi đều có chỗ để bắt đầu.',
    description: 'Đọc bài học, tự luyện, hỏi trợ lý học tập và nhìn thấy tiến độ của chính mình.',
    image: studentArt,
    className: 'student',
  },
  {
    number: '03',
    role: 'Quản trị viên',
    title: 'Một nền tảng gọn gàng cho cả trường.',
    description: 'Sắp xếp tài khoản, lớp học và phân công giảng dạy để mọi người luôn ở đúng nơi.',
    image: adminArt,
    className: 'admin',
  },
]

type Props = {
  onApiSignIn: (username: string, password: string) => Promise<void>
}

export function LandingPage({ onApiSignIn }: Props) {
  const [searchParams, setSearchParams] = useSearchParams()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const heroRef = useRef<HTMLElement>(null)
  const loginOpen = searchParams.get('login') === '1'

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (loginOpen && !dialog.open) dialog.showModal()
    if (!loginOpen && dialog.open) dialog.close()
  }, [loginOpen])

  useEffect(() => {
    const hero = heroRef.current
    if (!hero) return

    let isVisible = false
    function updateMotion() {
      hero?.classList.toggle('landing-hero-active', isVisible && !document.hidden)
    }

    const observer = new IntersectionObserver(([entry]) => {
      isVisible = entry.isIntersecting
      updateMotion()
    }, { threshold: 0.1 })

    observer.observe(hero)
    document.addEventListener('visibilitychange', updateMotion)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', updateMotion)
    }
  }, [])

  function closeLogin() {
    const next = new URLSearchParams(searchParams)
    next.delete('login')
    setSearchParams(next, { replace: true })
  }

  function openLogin() {
    const next = new URLSearchParams(searchParams)
    next.set('login', '1')
    setSearchParams(next)
  }

  return (
    <div className="landing-page">
      <a className="landing-skip" href="#landing-main">Bỏ qua điều hướng</a>

      <header className="landing-header">
        <Link className="landing-brand" to="/" aria-label="EduCraft - Trang chủ">
          <img src={wordmark} alt="EduCraft" />
        </Link>
        <button className="landing-login-trigger" type="button" onClick={openLogin}>
          <span>Đăng nhập</span>
          <span className="landing-login-arrow" aria-hidden="true"><ArrowUpRight size={18} strokeWidth={2.3} /></span>
        </button>
      </header>

      <main id="landing-main">
        <section className="landing-hero" ref={heroRef} aria-labelledby="landing-title">
          <img className="landing-hero-art" src={heroArt} alt="Cô giáo cùng hai học sinh trao đổi bên những cuốn vở trong lớp học" fetchPriority="high" />
          <div className="landing-hero-wash" aria-hidden="true" />
          <div className="landing-hero-content">
            <h1 id="landing-title">
              <span className="landing-title-line">Một bài học.</span>
              <em className="landing-title-line">Muôn cách</em>
              <span className="landing-title-line">để khám phá.</span>
            </h1>
            <p>EduCraft kết nối người dạy, người học và nhà trường trong một hành trình học tập sống động.</p>
          </div>
          <div className="landing-hero-stamp" aria-hidden="true"><BookOpen size={28} /><span>Học theo<br />cách của mình</span></div>
        </section>

        <div className="landing-ribbon" aria-label="Hành trình học tập EduCraft">
          <span>Chuẩn bị bài học</span><span aria-hidden="true">✳</span>
          <span>Khơi mở tò mò</span><span aria-hidden="true">✳</span>
          <span>Ghi nhận tiến bộ</span>
        </div>

        <section className="landing-journey landing-section" id="hanh-trinh" aria-labelledby="landing-journey-title">
          <div className="landing-section-heading">
            <h2 id="landing-journey-title">Từ một ý tưởng<br />đến cả hành trình.</h2>
            <p>Bài học, hoạt động, phản hồi và tiến độ đi cùng nhau. Mỗi bước được nối tiếp để việc học không dừng ở một trang tài liệu.</p>
          </div>
          <div className="landing-journey-stage">
            <div className="landing-journey-spine" aria-hidden="true" />
            <article className="landing-journey-step">
              <span className="landing-step-mark">1</span>
              <div><h3>Giáo viên mở đường</h3><p>Công bố học liệu, tạo bài tập và đưa hoạt động lên lịch lớp.</p></div>
              <span className="landing-step-decoration landing-step-decoration-book" aria-hidden="true"><BookOpen size={34} /></span>
            </article>
            <article className="landing-journey-step">
              <span className="landing-step-mark">2</span>
              <div><h3>Học sinh thử sức</h3><p>Đọc, đặt câu hỏi, tự ôn và nộp bài ngay trong lớp học của mình.</p></div>
              <span className="landing-step-decoration landing-step-decoration-spark" aria-hidden="true"><Sparkles size={34} /></span>
            </article>
            <article className="landing-journey-step">
              <span className="landing-step-mark">3</span>
              <div><h3>Tiến bộ được nhìn thấy</h3><p>Phản hồi của giáo viên và kết quả đã chốt trở thành dấu mốc cho bước tiếp theo.</p></div>
              <span className="landing-step-decoration landing-step-decoration-check" aria-hidden="true"><Check size={34} /></span>
            </article>
          </div>
        </section>

        <section className="landing-roles landing-section" id="vai-tro" aria-labelledby="landing-roles-title">
          <div className="landing-section-heading landing-roles-heading">
            <h2 id="landing-roles-title">Ba góc nhìn.<br />Một không gian chung.</h2>
            <p>Ai cũng có một công việc riêng. EduCraft giữ những công việc ấy liền mạch.</p>
          </div>
          <div className="landing-role-grid">
            {chapters.map((chapter) => (
              <article className={`landing-role landing-role-${chapter.className}`} key={chapter.role}>
                <div className="landing-role-copy">
                  <span>{chapter.number} / {chapter.role}</span>
                  <h3>{chapter.title}</h3>
                  <p>{chapter.description}</p>
                </div>
                <div className="landing-role-art"><img src={chapter.image} alt="" loading="lazy" /></div>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-finale landing-section" aria-labelledby="landing-finale-title">
          <div className="landing-finale-spark" aria-hidden="true">✳</div>
          <h2 id="landing-finale-title">Sẵn sàng viết tiếp<br />câu chuyện học tập?</h2>
          <p>Không gian của bạn đang đợi.</p>
        </section>
      </main>

      <footer className="landing-footer">
        <Link className="landing-footer-brand" to="/" aria-label="EduCraft - Về đầu trang"><img src={logomark} alt="" /><span>educraft</span></Link>
        <span>Không gian học tập cho giáo viên và học sinh.</span>
      </footer>

      <dialog
        className="landing-login-dialog"
        ref={dialogRef}
        aria-labelledby="login-title"
        onClose={closeLogin}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close()
        }}
      >
        <button className="landing-login-close" type="button" aria-label="Đóng đăng nhập" onClick={() => dialogRef.current?.close()}>
          <X size={22} aria-hidden="true" />
        </button>
        <LoginForm onApiSignIn={onApiSignIn} />
      </dialog>
    </div>
  )
}
