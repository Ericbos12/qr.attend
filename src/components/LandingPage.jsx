/**
 * Public marketing landing page for AttendLoop.
 */
import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { useGsapContext } from '../gsap';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Check,
  Clock,
  Download,
  FileSpreadsheet,
  Lock,
  MapPin,
  Menu,
  QrCode,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import BrandLogo from './BrandLogo';

const TIMELINE_STEPS = [
  {
    time: '08:00',
    icon: BookOpen,
    title: 'Open your course',
    text: 'Pick a saved course code from your dashboard and start a session in one click.',
  },
  {
    time: '08:01',
    icon: QrCode,
    title: 'Put the QR on screen',
    text: 'Full-screen projector view rotates the QR every 5 to 30 seconds so screenshots expire fast.',
  },
  {
    time: '08:02',
    icon: Smartphone,
    title: 'Students scan on their phones',
    text: 'Phone camera opens the check-in page straight away. They enter their Student ID once and appear on your register.',
  },
  {
    time: '08:15',
    icon: Clock,
    title: 'Late arrivals tagged automatically',
    text: 'Set a cutoff like 15 minutes. Anyone who checks in after that is marked Late on the register.',
  },
  {
    time: 'End of class',
    icon: FileSpreadsheet,
    title: 'Download CSV or PDF',
    text: 'Export the sheet for Excel or print a clean PDF register. Everything stays grouped by course.',
  },
];

const COMPARE_ROWS = [
  {
    task: '120-student lecture roll call',
    before: '10 to 15 minutes passing sheets across rows',
    after: 'Under a minute with a projected QR code',
  },
  {
    task: 'Friends signing for absent classmates',
    before: 'Easy to scribble an extra name on paper',
    after: 'Rotating QR, one phone per session, optional GPS pin',
  },
  {
    task: 'Tracking who walked in late',
    before: 'No timestamp next to handwritten names',
    after: 'Exact check-in time with Present or Late status',
  },
  {
    task: 'Semester attendance totals',
    before: 'Hours typing names from paper into Excel',
    after: 'Course and student totals calculated as you go',
  },
  {
    task: 'Opening in the lecture hall',
    before: 'Hunting through folders and browser tabs',
    after: 'Installable desktop app with a dedicated projector screen',
  },
];

const SETUP_STEPS = [
  {
    title: 'Create your account',
    text: 'Sign up with your email and password, confirm the 6-digit code, and start your 30-day free trial.',
  },
  {
    title: 'Add your courses once',
    text: 'Save your course codes, titles, and lecture rooms so starting any class takes two clicks.',
  },
  {
    title: 'Project and export',
    text: 'Show the live QR code in class, watch names come in, and download CSV or PDF sheets whenever you need them.',
  },
];

const FAQ_ITEMS = [
  {
    q: 'Do students need to download an app or create an account?',
    a: 'No. Students point their phone camera at the projected QR code, open the link in their browser, and enter their Student ID and name. No app store download and no student password.',
  },
  {
    q: 'What if a student sends a screenshot of the QR code on WhatsApp?',
    a: 'The QR code changes every 5 to 30 seconds and only gives a short single-use ticket. With one-device locking and optional 75m classroom GPS turned on, forwarded screenshots expire before they can be used.',
  },
  {
    q: 'Can I add AttendLoop to my laptop desktop?',
    a: 'Yes. Once you sign in, click "Add to Desktop" in the sidebar or account menu to install it on Windows, Mac, or your phone. It opens in its own app window without browser tabs.',
  },
  {
    q: 'What happens after the 30-day free trial?',
    a: 'Your courses, sessions, and attendance records stay saved. When you want to keep taking attendance, pick a prepaid Monthly Pass (GH₵50) or Semester Pass (GH₵200) via Mobile Money or Card. Nothing auto-renews.',
  },
  {
    q: 'What if I forget my password?',
    a: 'Reset it anytime with a 6-digit code sent to your email. You can do it from "Forgot password?" on the sign-in screen or directly inside the app under Account.',
  },
];

const LIVE_FEED_DEMO = [
  { id: '10948211', name: 'Ama Osei', time: '08:01:14', status: 'present' },
  { id: '10948304', name: 'Kwame Mensah', time: '08:01:29', status: 'present' },
  { id: '10948157', name: 'Abena Boateng', time: '08:02:05', status: 'present' },
  { id: '10948492', name: 'Kofi Agyemang', time: '08:16:41', status: 'late' },
];

const QR_MATRIX = [
  1, 1, 1, 0, 1, 0, 1, 1, 1,
  1, 0, 1, 0, 0, 1, 1, 0, 1,
  1, 1, 1, 1, 0, 0, 1, 1, 1,
  0, 0, 1, 1, 1, 0, 0, 1, 0,
  1, 0, 0, 1, 0, 1, 1, 0, 1,
  0, 1, 1, 0, 1, 1, 0, 1, 0,
  1, 1, 1, 0, 1, 0, 1, 0, 1,
  1, 0, 1, 1, 0, 1, 0, 1, 1,
  1, 1, 1, 0, 1, 0, 1, 1, 0,
];

function HeroShowcase() {
  const [countdown, setCountdown] = useState(6);
  const [sliceIndex, setSliceIndex] = useState(0);
  const prefersReduced = useReducedMotion();
  const showcaseRef = useRef(null);
  const qrGridRef = useRef(null);

  useEffect(() => {
    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          setSliceIndex((s) => (s + 1) % 4);
          return 6;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Continuous ambient GSAP float on the phone check-in card & live dot
  useGsapContext(
    showcaseRef,
    (gsap) => {
      gsap.to('.lp-phone-card', {
        y: -7,
        duration: 2.8,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
      });
      gsap.to('.lp-live-dot', {
        scale: 1.35,
        opacity: 0.55,
        duration: 1.1,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut',
      });
    },
    []
  );

  // Subtle GSAP snap pulse whenever the demo QR rotates
  useGsapContext(
    qrGridRef,
    (gsap) => {
      if (sliceIndex === 0) return;
      gsap.fromTo(
        qrGridRef.current,
        { scale: 0.94, opacity: 0.72 },
        { scale: 1, opacity: 1, duration: 0.35, ease: 'power2.out', clearProps: 'transform,opacity' }
      );
    },
    [sliceIndex]
  );

  return (
    <motion.div
      ref={showcaseRef}
      className="lp-hero-visual"
      aria-label="AttendLoop projector and student phone preview"
      initial={prefersReduced ? false : { opacity: 0, scale: 0.88, clipPath: 'inset(22% 22% 22% 22% round 24px)' }}
      animate={{ opacity: 1, scale: 1, clipPath: 'inset(0% 0% 0% 0% round 16px)' }}
      transition={{ duration: prefersReduced ? 0.1 : 0.9, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
    >
      {/* Main Browser Frame (angled subtly on desktop like an editorial product shot) */}
      <div className="lp-browser">
        <div className="lp-browser-bar">
          <div className="lp-browser-dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <div className="lp-browser-url">
            <Lock size={11} aria-hidden="true" />
            <span>attend.ricloop.site/session/cs204/present</span>
          </div>
          <span className="lp-live-tag">
            <span className="lp-live-dot" /> Live
          </span>
        </div>

        <div className="lp-browser-body">
          <div className="lp-qr-stage">
            <div className="lp-qr-course">CS 204 · Lecture Hall B</div>
            <div className="lp-qr-paper" aria-hidden="true">
              <div className="lp-qr-grid" ref={qrGridRef}>
                {QR_MATRIX.map((cell, i) => {
                  const isDynamic = i > 26 && i < 54 && i % 2 === 1;
                  const active = isDynamic ? (cell + sliceIndex + i) % 2 === 1 : Boolean(cell);
                  return <span key={i} className={active ? 'is-on' : ''} />;
                })}
              </div>
            </div>
            <div className="lp-qr-meta tnum">
              <span>Rotates in {countdown}s</span>
              <span>·</span>
              <span>Device lock on</span>
            </div>
          </div>

          <div className="lp-feed-stage">
            <div className="lp-feed-head">
              <div>
                <div className="lp-feed-title">Today’s register</div>
                <div className="lp-feed-sub">48 checked in · 75m GPS active</div>
              </div>
              <span className="lp-feed-count tnum">48</span>
            </div>

            <ul className="lp-feed-list">
              {LIVE_FEED_DEMO.map((row) => (
                <li key={row.id}>
                  <div>
                    <div className="lp-feed-name">{row.name}</div>
                    <div className="lp-feed-id mono">
                      {row.id} · {row.time}
                    </div>
                  </div>
                  <span className={`lp-pill-status is-${row.status}`}>
                    {row.status === 'late' ? 'Late' : 'Present'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Overlapping Student Phone Check-In Card */}
      <div className="lp-phone-card" aria-hidden="true">
        <div className="lp-phone-notch" />
        <div className="lp-phone-head">
          <span className="lp-phone-course">CS 204</span>
          <span className="lp-phone-ok">
            <Check size={12} /> Checked in
          </span>
        </div>
        <div className="lp-phone-student">Ama Osei</div>
        <div className="lp-phone-id mono">10948211 · 08:01</div>
        <div className="lp-phone-loc">
          <MapPin size={11} /> 14m from room · Verified
        </div>
      </div>
    </motion.div>
  );
}

export default function LandingPage({ onNavigate }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useGsapContext(
    rootRef,
    (gsap) => {
      // Hero staggered entrance timeline
      gsap.from('.lp-hero-copy > *', {
        opacity: 0,
        y: 18,
        duration: 0.65,
        stagger: 0.08,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
      });

      // Trust strip items
      gsap.from('.lp-trust-list li', {
        opacity: 0,
        y: 14,
        duration: 0.5,
        stagger: 0.06,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '.lp-trust',
          start: 'top 88%',
          once: true,
        },
      });

      // 5-step lecture timeline
      gsap.from('#how-it-works .lp-day-step', {
        opacity: 0,
        y: 26,
        duration: 0.6,
        stagger: 0.1,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '#how-it-works .lp-day',
          start: 'top 82%',
          once: true,
        },
      });

      // Security guard rows
      gsap.from('.lp-guard-row', {
        opacity: 0,
        x: 20,
        duration: 0.55,
        stagger: 0.1,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '.lp-guard-row',
          start: 'top 85%',
          once: true,
        },
      });

      // Attendance ring SVG draw + percentage counter
      const ringEl = rootRef.current?.querySelector('.lp-ring-fill');
      const pctEl = rootRef.current?.querySelector('.lp-ring-pct');
      if (ringEl && pctEl) {
        const circumference = 2 * Math.PI * 54;
        const counter = { val: 0 };
        gsap.fromTo(
          ringEl,
          { attr: { 'stroke-dasharray': `0 ${circumference}` } },
          {
            attr: { 'stroke-dasharray': `${circumference * 0.88} ${circumference}` },
            duration: 1.25,
            ease: 'power2.out',
            scrollTrigger: {
              trigger: '.lp-ring-card',
              start: 'top 82%',
              once: true,
            },
          }
        );
        gsap.to(counter, {
          val: 88,
          duration: 1.25,
          ease: 'power2.out',
          onUpdate: () => {
            pctEl.textContent = `${Math.round(counter.val)}%`;
          },
          scrollTrigger: {
            trigger: '.lp-ring-card',
            start: 'top 82%',
            once: true,
          },
        });
      }

      // Comparison table rows
      gsap.from('.lp-compare tbody tr', {
        opacity: 0,
        y: 16,
        duration: 0.45,
        stagger: 0.07,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '.lp-compare',
          start: 'top 84%',
          once: true,
        },
      });

      // 3-step setup
      gsap.from('.lp-step', {
        opacity: 0,
        x: 20,
        duration: 0.55,
        stagger: 0.12,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '.lp-steps',
          start: 'top 84%',
          once: true,
        },
      });

      // Pricing cards
      gsap.from('#pricing .lp-price-card', {
        opacity: 0,
        y: 26,
        scale: 0.97,
        duration: 0.6,
        stagger: 0.1,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '#pricing .lp-pricing-grid',
          start: 'top 84%',
          once: true,
        },
      });

      // FAQ items
      gsap.from('.lp-faq-item', {
        opacity: 0,
        y: 14,
        duration: 0.45,
        stagger: 0.07,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '.lp-faq-list',
          start: 'top 85%',
          once: true,
        },
      });

      // Final CTA
      gsap.from('.lp-cta', {
        opacity: 0,
        y: 22,
        scale: 0.98,
        duration: 0.6,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '.lp-cta',
          start: 'top 88%',
          once: true,
        },
      });
    },
    []
  );

  return (
    <div className="lp" ref={rootRef}>
      {/* Top Navigation */}
      <header className={`lp-nav ${scrolled || mobileMenuOpen ? 'is-scrolled' : ''}`}>
        <div className="lp-wrap lp-nav-inner">
          <a
            href="/"
            className="lp-nav-logo"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          >
            <BrandLogo size={28} />
          </a>

          <nav className="lp-nav-links" aria-label="Primary">
            <a href="#how-it-works">How it works</a>
            <a href="#features">Features</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">FAQ</a>
          </nav>

          <div className="lp-nav-actions">
            <button
              type="button"
              className="lp-nav-signin"
              onClick={() => onNavigate('/login')}
            >
              Sign in
            </button>

            <button
              type="button"
              className="lp-btn lp-btn-primary lp-btn-sm"
              onClick={() => onNavigate('/signup')}
            >
              Get started
            </button>
          </div>

          <button
            type="button"
            className="lp-nav-toggle"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="lp-mobile-menu">
            <nav aria-label="Mobile">
              <a href="#how-it-works" onClick={() => setMobileMenuOpen(false)}>How it works</a>
              <a href="#features" onClick={() => setMobileMenuOpen(false)}>Features</a>
              <a href="#pricing" onClick={() => setMobileMenuOpen(false)}>Pricing</a>
              <a href="#faq" onClick={() => setMobileMenuOpen(false)}>FAQ</a>
            </nav>
            <div className="lp-mobile-actions">
              <button
                type="button"
                className="lp-btn lp-btn-ghost lp-btn-block"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigate('/login');
                }}
              >
                Sign in
              </button>
              <button
                type="button"
                className="lp-btn lp-btn-primary lp-btn-block"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigate('/signup');
                }}
              >
                Get started
              </button>
            </div>
          </div>
        )}
      </header>

      <main>
        {/* Hero */}
        <section className="lp-hero">
          <div className="lp-hero-grid-bg" aria-hidden="true" />
          <div className="lp-wrap lp-hero-inner">
            <div className="lp-hero-copy">
              <span className="lp-chip">
                <span className="lp-chip-dot" aria-hidden="true" />
                Built for lecturers and teachers in Ghana
              </span>

              <h1>
                The class register, <em>without the paper.</em>
              </h1>

              <p className="lp-hero-sub">
                Put a rotating QR code on the projector. Students scan with their phone camera,
                enter their Student ID once, and show up on your list. No app to install, no sheet
                to pass around.
              </p>

              <div className="lp-hero-ctas">
                <button
                  type="button"
                  className="lp-btn lp-btn-primary"
                  onClick={() => onNavigate('/signup')}
                >
                  <span>Get started</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </button>

                <button
                  type="button"
                  className="lp-btn lp-btn-ghost"
                  onClick={() => onNavigate('/login')}
                >
                  Sign in
                </button>
              </div>

              <p className="lp-hero-note">
                30 days free. No card or Mobile Money required today.
              </p>
            </div>

            <HeroShowcase />
          </div>
        </section>

        {/* Quiet Trust Strip */}
        <section className="lp-trust" aria-label="Core capabilities">
          <ul className="lp-wrap lp-trust-list">
            <li>
              <QrCode size={16} aria-hidden="true" />
              <span>Rotating 5–30s QR codes</span>
            </li>
            <li>
              <Smartphone size={16} aria-hidden="true" />
              <span>No student app or login</span>
            </li>
            <li>
              <ShieldCheck size={16} aria-hidden="true" />
              <span>One device per session</span>
            </li>
            <li>
              <MapPin size={16} aria-hidden="true" />
              <span>Optional 75m GPS radius</span>
            </li>
            <li>
              <Download size={16} aria-hidden="true" />
              <span>CSV &amp; PDF exports</span>
            </li>
          </ul>
        </section>

        {/* Dark Band: A Lecture, Minute by Minute */}
        <section id="how-it-works" className="lp-section lp-dark">
          <div className="lp-wrap">
            <div className="lp-section-head">
              <p className="lp-eyebrow on-dark">One lecture</p>
              <h2>
                From start of class to exported sheet, <em>in five steps.</em>
              </h2>
              <p className="lp-section-sub">
                Designed around how lectures and tutorials actually run, whether you teach 25 students or 400.
              </p>
            </div>

            <ol className="lp-day">
              {TIMELINE_STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <li key={step.title} className="lp-day-step">
                    <span className="lp-day-time mono">{step.time}</span>
                    <span className="lp-day-node" aria-hidden="true">
                      <Icon size={17} />
                    </span>
                    <h3>{step.title}</h3>
                    <p>{step.text}</p>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {/* Feature Blocks */}
        <section id="features" className="lp-section">
          <div className="lp-wrap">
            <div className="lp-section-head lp-section-head-left">
              <p className="lp-eyebrow">What it handles</p>
              <h2>
                Accurate attendance, <em>without policing the room.</em>
              </h2>
            </div>

            <div className="lp-feature">
              <div className="lp-feature-copy">
                <span className="lp-feature-icon" aria-hidden="true">
                  <ShieldCheck size={19} />
                </span>
                <h3>Stop screenshots and proxy signing</h3>
                <p>
                  A student in a hostel shouldn’t be able to check in using a photo from a group chat.
                  AttendLoop checks the code, the phone, and optionally the room location before recording a name.
                </p>
                <ul className="lp-ticks">
                  <li>
                    <Check size={16} aria-hidden="true" />
                    <span>QR codes refresh every 5 to 30 seconds with single-use tickets</span>
                  </li>
                  <li>
                    <Check size={16} aria-hidden="true" />
                    <span>One check-in per phone per session blocks signing for a friend</span>
                  </li>
                  <li>
                    <Check size={16} aria-hidden="true" />
                    <span>Optional classroom GPS radius confirms students are inside the room</span>
                  </li>
                </ul>
              </div>

              <div className="lp-panel-card">
                <div className="lp-guard-row">
                  <span className="lp-guard-dot is-ok" aria-hidden="true" />
                  <div className="lp-guard-text">
                    <strong>Ama Osei · 10948211</strong>
                    <span>Valid QR slice · Unique device · 14m from room</span>
                  </div>
                  <span className="lp-pill-status is-present">Present</span>
                </div>

                <div className="lp-guard-row">
                  <span className="lp-guard-dot is-warn" aria-hidden="true" />
                  <div className="lp-guard-text">
                    <strong>Kofi Agyemang · 10948492</strong>
                    <span>Checked in 16 minutes after start cutoff</span>
                  </div>
                  <span className="lp-pill-status is-late">Late</span>
                </div>

                <div className="lp-guard-row">
                  <span className="lp-guard-dot is-bad" aria-hidden="true" />
                  <div className="lp-guard-text">
                    <strong>Forwarded screenshot</strong>
                    <span>Expired QR token / duplicate phone rejected</span>
                  </div>
                  <span className="lp-pill-status is-blocked">Blocked</span>
                </div>
              </div>
            </div>

            <div className="lp-feature lp-feature-flip">
              <div className="lp-feature-copy">
                <span className="lp-feature-icon" aria-hidden="true">
                  <BarChart3 size={19} />
                </span>
                <h3>Registers ready when the semester ends</h3>
                <p>
                  Stop typing handwritten names into Excel at the end of term. Filter by course and
                  date range to see every student’s attendance percentage and download clean files.
                </p>
                <ul className="lp-ticks">
                  <li>
                    <Check size={16} aria-hidden="true" />
                    <span>Excel-ready CSV and clean printable PDF sheets</span>
                  </li>
                  <li>
                    <Check size={16} aria-hidden="true" />
                    <span>Manual entry and Present/Late edits when a student’s phone is off</span>
                  </li>
                  <li>
                    <Check size={16} aria-hidden="true" />
                    <span>Per-student attendance rates across all sessions in a course</span>
                  </li>
                </ul>
              </div>

              <div className="lp-panel-card lp-ring-card">
                <svg viewBox="0 0 140 140" width="136" height="136" role="img" aria-label="88% average course attendance">
                  <circle cx="70" cy="70" r="54" className="lp-ring-track" />
                  <circle
                    cx="70"
                    cy="70"
                    r="54"
                    className="lp-ring-fill"
                    strokeDasharray={`${2 * Math.PI * 54 * 0.88} ${2 * Math.PI * 54}`}
                    transform="rotate(-90 70 70)"
                  />
                  <text x="70" y="68" textAnchor="middle" className="lp-ring-pct">
                    88%
                  </text>
                  <text x="70" y="86" textAnchor="middle" className="lp-ring-sub">
                    attended
                  </text>
                </svg>

                <dl className="lp-ring-stats">
                  <div>
                    <dt>Sessions held</dt>
                    <dd className="tnum">12 lectures</dd>
                  </div>
                  <div>
                    <dt>On-time check-ins</dt>
                    <dd className="tnum is-good">92.4%</dd>
                  </div>
                  <div>
                    <dt>Downloads</dt>
                    <dd>CSV &amp; PDF</dd>
                  </div>
                </dl>
              </div>
            </div>
          </div>
        </section>

        {/* Paper vs AttendLoop Table */}
        <section className="lp-section lp-soft">
          <div className="lp-wrap">
            <div className="lp-section-head">
              <p className="lp-eyebrow">Side by side</p>
              <h2>
                Paper sheets vs. <em>AttendLoop</em>
              </h2>
            </div>

            <div className="lp-compare-wrap">
              <table className="lp-compare">
                <thead>
                  <tr>
                    <th scope="col">Task</th>
                    <th scope="col">Paper sheets</th>
                    <th scope="col">AttendLoop</th>
                  </tr>
                </thead>
                <tbody>
                  {COMPARE_ROWS.map((row) => (
                    <tr key={row.task}>
                      <th scope="row">{row.task}</th>
                      <td data-label="Paper sheets">{row.before}</td>
                      <td data-label="AttendLoop">
                        <span className="lp-compare-yes">
                          <Check size={16} aria-hidden="true" />
                          <span>{row.after}</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* 3-Step Setup */}
        <section className="lp-section">
          <div className="lp-wrap lp-setup">
            <div className="lp-setup-copy">
              <p className="lp-eyebrow">Getting started</p>
              <h2>
                Set up before your <em>next class.</em>
              </h2>
              <p>
                No student list upload or IT request required. Create an account in two minutes and
                try it in class free for 30 days.
              </p>
              <button
                type="button"
                className="lp-btn lp-btn-primary"
                onClick={() => onNavigate('/signup')}
              >
                <span>Create free account</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            </div>

            <ol className="lp-steps">
              {SETUP_STEPS.map((step, idx) => (
                <li key={step.title} className="lp-step">
                  <span className="lp-step-n tnum" aria-hidden="true">
                    {idx + 1}
                  </span>
                  <div>
                    <h3>{step.title}</h3>
                    <p>{step.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="lp-section lp-soft">
          <div className="lp-wrap">
            <div className="lp-section-head">
              <p className="lp-eyebrow">Pricing</p>
              <h2>
                30 days free, then <em>prepaid passes.</em>
              </h2>
              <p className="lp-section-sub">
                Start with a full 30-day trial. Pay with Mobile Money or Card only when you want a pass. Nothing auto-renews.
              </p>
            </div>

            <div className="lp-pricing-grid">
              <div className="lp-price-card">
                <div className="lp-price-head">
                  <span className="lp-price-tag">Included on sign-up</span>
                  <h3>30-Day Free Trial</h3>
                  <div className="lp-price-amount">
                    <span className="lp-price-num tnum">GH₵0</span>
                    <span className="lp-price-period">/ 30 days</span>
                  </div>
                  <p>Try every feature in your real classes before paying anything.</p>
                </div>
                <ul className="lp-price-list">
                  <li><Check size={15} /> Unlimited courses and sessions</li>
                  <li><Check size={15} /> Rotating QR and device lock</li>
                  <li><Check size={15} /> Classroom GPS geofencing</li>
                  <li><Check size={15} /> Reports, CSV &amp; PDF exports</li>
                </ul>
                <button
                  type="button"
                  className="lp-btn lp-btn-ghost lp-btn-block"
                  onClick={() => onNavigate('/signup')}
                >
                  Start free trial
                </button>
              </div>

              <div className="lp-price-card">
                <div className="lp-price-head">
                  <span className="lp-price-tag">30-day pass</span>
                  <h3>Monthly Pass</h3>
                  <div className="lp-price-amount">
                    <span className="lp-price-num tnum">GH₵50</span>
                    <span className="lp-price-period">/ 30 days</span>
                  </div>
                  <p>For day-to-day class attendance with no contract.</p>
                </div>
                <ul className="lp-price-list">
                  <li><Check size={15} /> Unlimited courses and live sessions</li>
                  <li><Check size={15} /> Rotating QR codes (3–30s refresh)</li>
                  <li><Check size={15} /> One-device anti-proxy lock</li>
                  <li><Check size={15} /> Projector view, Present/Late &amp; CSV/PDF</li>
                </ul>
                <button
                  type="button"
                  className="lp-btn lp-btn-ghost lp-btn-block"
                  onClick={() => onNavigate('/signup')}
                >
                  Get started
                </button>
              </div>

              <div className="lp-price-card is-featured">
                <div className="lp-price-head">
                  <span className="lp-price-tag is-featured">Save GH₵50</span>
                  <h3>Semester Pass</h3>
                  <div className="lp-price-amount">
                    <span className="lp-price-num tnum">GH₵200</span>
                    <span className="lp-price-period">/ 5 months</span>
                  </div>
                  <p>Covers a full semester (150 days) with GPS and analytics.</p>
                </div>
                <ul className="lp-price-list">
                  <li><Check size={15} /> Everything in Monthly Pass for 5 months</li>
                  <li><Check size={15} /> Classroom GPS radius verification</li>
                  <li><Check size={15} /> Cross-session attendance reports</li>
                  <li><Check size={15} /> Bulk semester CSV &amp; PDF exports</li>
                </ul>
                <button
                  type="button"
                  className="lp-btn lp-btn-primary lp-btn-block"
                  onClick={() => onNavigate('/signup')}
                >
                  Start 30-day free trial
                </button>
              </div>
            </div>

            <p className="lp-pricing-note">
              Payments handled by Paystack (MTN MoMo, Telecel Cash, AT Money, Visa and Mastercard).
            </p>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="lp-section">
          <div className="lp-wrap lp-faq">
            <div className="lp-faq-head">
              <p className="lp-eyebrow">Questions</p>
              <h2>
                Common <em>questions</em>
              </h2>
              <p>What lecturers usually ask before their first session.</p>
            </div>

            <div className="lp-faq-list">
              {FAQ_ITEMS.map((item) => (
                <details key={item.q} className="lp-faq-item">
                  <summary>{item.q}</summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Final Dark CTA */}
        <section className="lp-section lp-tight">
          <div className="lp-wrap">
            <div className="lp-cta">
              <div>
                <h2>
                  Try it in your <em>next lecture.</em>
                </h2>
                <p>
                  Create an account in two minutes and start taking QR attendance free for 30 days.
                </p>
              </div>
              <div className="lp-cta-actions">
                <button
                  type="button"
                  className="lp-btn lp-btn-light"
                  onClick={() => onNavigate('/signup')}
                >
                  <span>Create free account</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="lp-btn lp-btn-outline-light"
                  onClick={() => onNavigate('/login')}
                >
                  Sign in
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="lp-footer">
        <div className="lp-wrap lp-footer-inner">
          <div className="lp-footer-brand">
            <BrandLogo size={25} />
            <p>QR code class attendance by Ricloop.</p>
          </div>

          <div className="lp-footer-links">
            <a
              href="/login"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/login');
              }}
            >
              Sign in
            </a>
            <a
              href="/signup"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/signup');
              }}
            >
              Sign up
            </a>
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/privacy');
              }}
            >
              Privacy Policy
            </a>
            <a
              href="/terms"
              onClick={(e) => {
                e.preventDefault();
                onNavigate('/terms');
              }}
            >
              Terms
            </a>
            <a
              href="https://ricloop.site"
              target="_blank"
              rel="noopener noreferrer"
              className="lp-footer-ricloop"
            >
              <img src="/ricloop-logo.png" alt="Ricloop" width={16} height={16} />
              <span>Ricloop · 2027</span>
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
