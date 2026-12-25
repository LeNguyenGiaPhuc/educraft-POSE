import { ArrowUpRight, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link, useSearchParams } from 'react-router'
import wordmark from '../assets/educraft/brand/wordmark.svg'
import craneArt from '../assets/educraft/illustrations/landing-origami-crane.webp'
import heroArt from '../assets/educraft/illustrations/landing-paper-world-panorama.webp'
import { LoginForm } from './LoginForm'
import './landing.css'

type Props = {
  onApiSignIn: (username: string, password: string) => Promise<void>
  onGoogleSignIn: (credential: string) => Promise<void>
}

function OrigamiFlight() {
  return (
    <svg className="landing-flight" viewBox="0 0 500 155" aria-hidden="true">
      <defs>
        <path id="landing-flight-route" pathLength="100" d="M10 143 C71 155 111 110 169 110 S244 132 303 94 S365 66 409 56" />
        <mask id="landing-flight-trail" maskUnits="userSpaceOnUse" x="0" y="0" width="500" height="155">
          <use className="landing-trail-mask" href="#landing-flight-route" fill="none" stroke="white" strokeWidth="8" />
        </mask>
      </defs>
      <use href="#landing-flight-route" fill="none" stroke="#9077c6" strokeWidth="1.8" strokeDasharray="1 1.15" strokeLinecap="round" mask="url(#landing-flight-trail)" />
      <g className="landing-crane">
        <image href={craneArt} x="-25" y="-85" width="220" height="147" />
      </g>
    </svg>
  )
}

function PaperFoliage() {
  return (
    <svg className="landing-foliage" viewBox="0 0 1831 859" aria-hidden="true">
      <defs>
        <filter id="landing-wind-edge">
          <feGaussianBlur stdDeviation="2.5" />
        </filter>
        <mask id="landing-tall-tree-wind" maskUnits="userSpaceOnUse" x="0" y="0" width="1831" height="859">
          <path
            fill="white"
            filter="url(#landing-wind-edge)"
            d="M1160 -14 H1505 Q1528 2 1543 23 Q1560 27 1564 45 Q1548 55 1529 48 L1492 34 Q1477 47 1457 42 L1421 32 Q1400 59 1379 55 Q1350 58 1325 73 Q1305 88 1283 77 Q1272 68 1282 57 Q1301 48 1324 53 L1357 32 L1373 11 Q1348 5 1325 13 Q1305 26 1278 21 L1248 14 Q1230 30 1209 30 Q1183 25 1160 16 Z"
          />
        </mask>
        <mask id="landing-small-tree-wind" maskUnits="userSpaceOnUse" x="0" y="0" width="1831" height="859">
          <path
            fill="white"
            filter="url(#landing-wind-edge)"
            d="M1520 102 Q1526 89 1547 92 Q1552 76 1569 75 L1578 72 Q1581 54 1598 58 Q1618 56 1630 72 Q1641 74 1649 87 Q1664 84 1676 101 Q1688 107 1692 124 Q1687 133 1672 128 L1648 115 Q1636 121 1623 116 Q1605 122 1592 114 L1567 112 Q1554 119 1538 111 L1521 110 Z"
          />
        </mask>
        <mask id="landing-garden-wind" maskUnits="userSpaceOnUse" x="0" y="0" width="1831" height="859">
          <path
            fill="white"
            filter="url(#landing-wind-edge)"
            d="M785 377 Q808 405 792 441 Q819 425 844 436 Q867 435 886 458 Q899 487 879 502 Q855 520 830 502 L808 480 L815 535 Q845 517 869 522 Q894 510 916 535 Q938 562 915 575 Q890 589 862 570 L842 572 L814 613 L806 588 L793 515 Q778 488 757 481 L708 487 Q722 456 756 450 L776 448 Q750 431 752 415 Q773 417 783 434 Q777 402 785 377Z"
          />
        </mask>
      </defs>
      <g mask="url(#landing-tall-tree-wind)">
        <image className="landing-canopy landing-canopy-tall" href={heroArt} width="1831" height="859" />
      </g>
      <g mask="url(#landing-small-tree-wind)">
        <image className="landing-canopy landing-canopy-small" href={heroArt} width="1831" height="859" />
      </g>
      <g mask="url(#landing-garden-wind)">
        <image className="landing-canopy landing-canopy-garden" href={heroArt} width="1831" height="859" />
      </g>
    </svg>
  )
}

function PaperWorld() {
  return (
    <div className="landing-hero-picture">
      <div className="landing-artwork-window">
        <div className="landing-artwork">
          <img src={heroArt} alt="Một cuốn sách giấy mở ra thư viện, đường mòn và vườn cây thu nhỏ." fetchPriority="high" />
          <div className="landing-scene-motion" aria-hidden="true">
            <PaperFoliage />
            <span className="landing-lantern-light" />
            <span className="landing-lantern-pool" />
            <div className="landing-petal-drift"><span /><span /><span /><span /><span /></div>
            <div className="landing-star-glints"><span /><span /><span /></div>
          </div>
        </div>
      </div>
    </div>
  )
}

export function LandingPage({ onApiSignIn, onGoogleSignIn }: Props) {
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

    let isVisible = true
    function updateMotion() {
      hero?.classList.toggle('landing-hero-active', isVisible && !document.hidden)
    }

    const observer = new IntersectionObserver(([entry]) => {
      isVisible = entry.isIntersecting
      updateMotion()
    }, { threshold: 0.1 })

    observer.observe(hero)
    updateMotion()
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
        <button className="landing-login-trigger" type="button" aria-haspopup="dialog" onClick={openLogin}>
          <span>Đăng nhập</span>
          <span className="landing-login-arrow" aria-hidden="true"><ArrowUpRight size={18} strokeWidth={2.3} /></span>
        </button>
      </header>

      <main id="landing-main" tabIndex={-1}>
        <section className="landing-hero" ref={heroRef} aria-labelledby="landing-title" data-paused={loginOpen || undefined}>
          <div className="landing-hero-content">
            <h1 id="landing-title">
              <span className="landing-title-line">Một bài học.</span>{' '}
              <em className="landing-title-line">Muôn cách</em>{' '}
              <span className="landing-title-line">để khám phá.</span>
            </h1>
            <p>EduCraft kết nối người dạy, người học và nhà trường trong một hành trình học tập sống động.</p>
          </div>
          <PaperWorld />
          <div className="landing-motes" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
          <OrigamiFlight />
        </section>
      </main>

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
        <LoginForm onApiSignIn={onApiSignIn} onGoogleSignIn={onGoogleSignIn} isOpen={loginOpen} />
      </dialog>
    </div>
  )
}
