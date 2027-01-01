import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowRight,
  CalendarClock,
  CalendarDays,
  Camera,
  Check,
  ChevronDown,
  CreditCard,
  Flame,
  HeartPulse,
  LayoutDashboard,
  LineChart,
  Lock,
  Play,
  Share,
  ShieldCheck,
  Smartphone,
  UsersRound,
  Utensils,
  WifiOff,
} from 'lucide-react'
import Wallpaper from '@/components/layout/Wallpaper'
import BrandMark from '@/components/brand/BrandMark'
import GoogleSignInButton from '@/components/auth/GoogleSignInButton'
import AppShowreel from '@/components/auth/AppShowreel'
import IOSInstallSheet from '@/components/shared/IOSInstallSheet'
import usePreviewWallpaper from '@/hooks/usePreviewWallpaper'
import usePageMeta from '@/hooks/usePageMeta'
import { readIOSInstallContext } from '@/lib/iosInstall'
import {
  PhoneFrame,
  WorkoutsMock,
} from '@/components/landing/AppMocks'

const PRIMARY_BUTTON = 'inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-[hsl(var(--accent-solid))] px-6 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/20 transition-all hover:brightness-95 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50'
const SECONDARY_BUTTON = 'inline-flex h-12 items-center justify-center gap-2 rounded-2xl border border-border bg-card/60 px-6 text-sm font-semibold text-foreground transition-all hover:bg-secondary/70 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50'

const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.uttar.fitness&pcampaignid=web_share&utm_source=website&utm_medium=landing&utm_campaign=launch_dec2026'

const STORE_SHOTS = [
  { src: '/store/01-daily-goals.jpg', alt: 'Uttar Fitness home screen with daily goals, streak and weekly progress' },
  { src: '/store/02-guided-workouts.jpg', alt: 'Uttar Fitness guided workouts library with suggested sessions' },
  { src: '/store/03-ask-uttar-ai.jpg', alt: 'Uttar AI coach chat inside Uttar Fitness' },
  { src: '/store/04-health-readiness.jpg', alt: 'Health readiness score, steps, heart rate and sleep in Uttar Fitness' },
  { src: '/store/05-calories-nutrition.jpg', alt: 'Meal and macro tracking in Uttar Fitness' },
  { src: '/store/06-weekly-progress.jpg', alt: 'Weekly progress summary and stats in Uttar Fitness' },
  { src: '/store/07-progress-checkins.jpg', alt: 'Private progress check-ins with measurements and photos in Uttar Fitness' },
  { src: '/store/08-body-weight.jpg', alt: 'Body weight trends in Uttar Fitness' },
]

/** Store badges on Android/desktop; iPhone visitors get the live web-app path. */
function StoreButtons({ className = '', iosContext, onShowInstall }) {
  if (iosContext?.isIOS) {
    // Inside an installed iPhone web app there is nothing to install.
    if (iosContext.standalone) return null
    return (
      <div className={`flex flex-col items-center gap-2 ${className}`}>
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <Link
            to="/login"
            className="inline-flex h-12 items-center gap-2.5 rounded-xl bg-[hsl(var(--accent-solid))] px-5 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/20 transition-all hover:brightness-95 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
          >
            <Smartphone className="h-4 w-4" aria-hidden="true" />
            Start on iPhone
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <button
            type="button"
            onClick={onShowInstall}
            className="inline-flex h-12 items-center gap-2 rounded-xl border border-border bg-card/60 px-4 text-sm font-semibold text-foreground transition-all hover:bg-secondary/70 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
          >
            <Share className="h-4 w-4" aria-hidden="true" />
            Add to Home Screen
          </button>
        </div>
        <p className="max-w-sm text-center text-[11px] leading-relaxed text-muted-foreground">
          Open in Safari — no App Store download needed. Apple Health sync will need the native iPhone app, coming later.
        </p>
        {iosContext.inAppBrowser && (
          <p className="max-w-sm text-center text-[11px] font-medium leading-relaxed text-[hsl(var(--warn-text))]">
            In Instagram or TikTok? Tap ••• → Open in Safari to sign in or install.
          </p>
        )}
      </div>
    )
  }

  return (
    <div className={`flex flex-wrap items-center gap-3 ${className}`}>
      <a
        href={PLAY_STORE_URL}
        target="_blank"
        rel="noreferrer"
        className="inline-flex h-12 items-center gap-2.5 rounded-xl bg-foreground px-4 text-background shadow-lg shadow-black/10 transition-all hover:brightness-110 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
        aria-label="Download Uttar Fitness on Google Play"
      >
        <Play className="h-5 w-5 fill-current" aria-hidden="true" />
        <span className="flex flex-col items-start leading-none">
          <span className="text-[9px] font-semibold uppercase tracking-wider opacity-70">Download on</span>
          <span className="text-[15px] font-bold leading-tight">Google Play</span>
        </span>
      </a>
      <span
        aria-disabled="true"
        title="Coming soon"
        className="inline-flex h-12 cursor-default items-center gap-2.5 rounded-xl border border-border bg-card/60 px-4 text-muted-foreground"
      >
        <Smartphone className="h-5 w-5" aria-hidden="true" />
        <span className="flex flex-col items-start leading-none">
          <span className="text-[9px] font-semibold uppercase tracking-wider opacity-70">Download on the</span>
          <span className="text-[15px] font-bold leading-tight">App Store</span>
        </span>
        <span className="ml-1 rounded-full bg-secondary px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
          Soon
        </span>
      </span>
    </div>
  )
}

const FEATURES = [
  {
    icon: Camera,
    title: 'Camera-counted reps in Focus Mode',
    copy: 'Timers, sets, and rest stay on screen while you train — and in Focus Mode your phone camera counts reps on-device, completing the check-in at your target. Nothing is recorded or uploaded.',
    detail: 'On-device counting · no video leaves your phone',
  },
  {
    icon: LayoutDashboard,
    title: 'Today, decided',
    copy: 'Your next workout, your streak, and your check-in on one calm screen. Open the app and know exactly what to do.',
    detail: 'One clear next step',
  },
  {
    icon: CalendarDays,
    title: 'Plans that bend',
    copy: 'Set a weekly split once, then move a day when life happens. The rest of the week reflows with you.',
    detail: 'Presets or build your own',
  },
  {
    icon: Utensils,
    title: 'Food without the friction',
    copy: 'Search foods, scan barcodes, and track calories and macros in seconds. Your diary stays out of the way.',
    detail: 'Barcode + macro tracking',
  },
  {
    icon: HeartPulse,
    title: 'Health in context',
    copy: 'Sleep, steps, weight, heart rate, and recovery sit beside your training, so the whole picture makes sense. On Android, Health Connect connects per phone — a new phone asks you to connect there instead of pretending you already did. On iPhone, the web app cannot read Apple Health yet; native sync is coming later.',
    detail: 'Read-only · per phone',
  },
  {
    icon: LineChart,
    title: 'Progress you can feel',
    copy: 'Streaks, personal records, and weekly charts show the work adding up — even on the weeks motivation dips. Steps synced from your health app earn 1 XP per 1,000 steps (max 20); manual entries never earn XP.',
    detail: 'Trends, not just totals',
  },
  {
    icon: UsersRound,
    title: 'Friend groups, together',
    copy: 'Create a private group of up to 20 friends, share its eight-character code, and see everyone’s XP in one place. One group at a time keeps it simple.',
    detail: 'Private · members only',
  },
  {
    icon: Flame,
    title: 'Consistency challenges',
    copy: 'Run a 7, 14, or 30-day target inside your group — workouts, active days, or health-synced steps. Reach the target to earn +50 XP once per challenge. Scores are counted on our servers from saved workouts and synced health data; manual entries never count.',
    detail: 'Tap refresh to update the board',
  },
  {
    icon: Lock,
    title: 'Private progress check-ins',
    copy: 'Weight, waist, chest, arms, and thighs, plus an optional photo and a note. Everything stays in your account — never shown to friends or on a leaderboard.',
    detail: 'Photos compressed on-device',
  },
]

const STEPS = [
  { title: 'Sign in with Google', copy: 'One tap. No passwords, no forms, no friction.' },
  { title: 'Pick your split', copy: 'Choose a preset or let Uttar AI build a week around your goals.' },
  { title: 'Show up', copy: 'The app handles the plan, the timer, the food log, and the proof.' },
]

const TRUST = [
  { icon: CreditCard, title: 'Flexible plans', copy: 'Optional Uttar Pro' },
  { icon: WifiOff, title: 'Works offline', copy: 'Logs sync later' },
  { icon: ShieldCheck, title: 'Your data stays yours', copy: 'No ads, no selling' },
  { icon: Smartphone, title: 'Any device', copy: 'Phone, tablet, desktop' },
]

const REAL_LIFE = [
  {
    icon: CalendarDays,
    title: 'Move a day, keep the plan',
    copy: 'Life happens. Shift a session and the rest of the week reflows instead of falling apart.',
  },
  {
    icon: WifiOff,
    title: 'Train without a signal',
    copy: 'Open the workout library and log a session offline. It syncs automatically when you are back.',
  },
  {
    icon: Flame,
    title: 'Protect the streak',
    copy: 'Short sessions count. Rest days count. Showing up is the metric that matters.',
  },
]

const REAL_WEEK = [
  { day: 'M', label: 'Push', state: 'done' },
  { day: 'T', label: 'Pull', state: 'done' },
  { day: 'W', label: 'Rest', state: 'rest' },
  { day: 'T', label: 'Legs', state: 'done' },
  { day: 'F', label: 'HIIT', state: 'moved' },
  { day: 'S', label: 'Legs', state: 'planned' },
  { day: 'S', label: 'Rest', state: 'rest' },
]

const WEEK_STYLES = {
  done: 'border-primary/30 bg-[hsl(var(--accent-solid))] text-primary-foreground',
  planned: 'border-primary/30 bg-primary/10 text-accent-ink',
  moved: 'border-amber-400/40 bg-amber-400/10 text-[hsl(var(--warn-text))]',
  rest: 'border-border/50 bg-secondary/60 text-muted-foreground',
}

const FAQS = [
  {
    q: 'What does Uttar Pro include?',
    a: 'The optional Uttar Pro subscription adds advanced insights and a higher daily AI allowance. You can explore the demo without an account.',
  },
  {
    q: 'Do I need a gym or equipment?',
    a: 'No. Choose bodyweight, dumbbells, or a full gym when you set up your plan. Each session shows what you need before you start.',
  },
  {
    q: 'Does it work offline?',
    a: 'The workout library and completed-session logging keep working through a dropped connection. Your logs sync automatically when you are back online.',
  },
  {
    q: 'What does Uttar AI actually do?',
    a: 'It builds workouts, adjusts your week, and answers training questions using your plan and recent logs — not generic advice.',
  },
  {
    q: 'Is my data private?',
    a: 'Your logs belong to your account. We use Firebase for storage and do not sell your personal data. Leaderboards and friend groups are opt-in: other opted-in users see only the handle, avatar, level, XP, and streak you choose to show — never your email, raw health values, or food logs. You can delete your account and data from Profile.',
  },
  {
    q: 'Are my progress photos private?',
    a: 'Yes. Progress check-ins — measurements, an optional photo, and notes — live only in your account. They are never shown to friends and never on a leaderboard. If you opt in, you can ask Uttar AI for feedback on a photo you choose, and it is only sent when you tap for feedback. Delete any check-in with one tap.',
  },
  {
    q: 'Why did a short walk earn 0 XP?',
    a: 'Steps earn 1 XP per 1,000 steps (max 20), so a walk under 1,000 steps is 0 XP. That is by design, not a bug — and manually entered values never earn XP.',
  },
  {
    q: 'How else can I earn XP?',
    a: 'Complete all daily habits for +15 XP once a day, finish a selected weekly challenge for +25 XP per challenge, and reach the target in a group consistency challenge for +50 XP once per challenge. All XP is verified on our servers and shares a 100 XP daily cap.',
  },
  {
    q: 'Can I use it on my phone?',
    a: 'Yes. On Android, install Uttar Fitness from Google Play. On iPhone, open this site in Safari and tap Share → Add to Home Screen — no App Store download needed. The iPhone web app cannot read Apple Health; native iPhone sync is coming later.',
  },
  {
    q: 'Can I import runs or export my data?',
    a: 'Yes. In Profile open Advanced / Data tools. CSV, GPX, and TCX runs are previewed on your device before they are saved, and you can download a JSON copy of your data anytime.',
  },
]

function Reveal({ children, delay = 0, className = '' }) {
  const reduceMotion = useReducedMotion()
  return (
    <motion.div
      className={className}
      initial={reduceMotion ? false : { opacity: 0, y: 24 }}
      whileInView={reduceMotion ? undefined : { opacity: 1, y: 0 }}
      // The generous top margin reveals anything the visitor has already
      // scrolled past, so an instant jump (anchor link, Cmd+End, restored
      // scroll position) never leaves a section stuck at opacity 0.
      viewport={{ once: true, margin: '10000px 0px -10% 0px' }}
      transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  )
}

/** A small conversion bar that appears after the hero and hides near the footer. */
function MobileCta() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const onScroll = () => {
      const nearFooter = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 180
      setVisible(window.scrollY > 720 && !nearFooter)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [])

  return (
    <nav
      aria-label="Quick start"
      className={`fixed inset-x-0 bottom-0 z-40 border-t border-border/50 bg-background/90 pt-3 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] backdrop-blur-xl transition-[transform,visibility] duration-300 sm:hidden ${visible ? 'visible translate-y-0' : 'invisible translate-y-full'}`}
      style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
    >
      <div className="mx-auto flex max-w-md gap-2">
        <Link
          to="/demo"
          className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-card/70 text-sm font-semibold text-foreground active:scale-[0.99]"
        >
          <Play className="h-3.5 w-3.5 fill-current" /> Try demo
        </Link>
        <Link
          to="/login"
          className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[hsl(var(--accent-solid))] text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/20 active:scale-[0.99]"
        >
          Get started <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </nav>
  )
}

export default function Landing() {
  const [iosInstallOpen, setIosInstallOpen] = useState(false)
  const iosContext = readIOSInstallContext()
  // Shares the demo's preview wallpaper, so a theme picked in the demo also
  // recolours the landing page. The saved app preference stays untouched.
  usePreviewWallpaper()
  usePageMeta({
    title: 'Uttar Fitness | The All In One Fitness App',
    description: 'The all-in-one fitness app for workouts, weekly plans, nutrition, sleep, health metrics, AI coaching, friend groups, consistency challenges, and private progress check-ins. Try the interactive demo — no account needed.',
    path: '/',
  })

  return (
    <div className="relative min-h-dvh-screen overflow-hidden">
      <Wallpaper />

      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-[max(1rem,env(safe-area-inset-left))] focus:top-[max(1rem,var(--safe-top))] focus:z-[60] focus:rounded-xl focus:bg-[hsl(var(--accent-solid))] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground">
        Skip to content
      </a>

      <header className="safe-top fixed inset-x-0 top-0 z-40 border-b border-border/40 bg-background/70 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-1 sm:gap-4 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:pl-[max(1.5rem,env(safe-area-inset-left))] sm:pr-[max(1.5rem,env(safe-area-inset-right))]">
          <Link to="/" className="flex items-center gap-1.5 sm:gap-3 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50" aria-label="Uttar Fitness home">
            <BrandMark className="h-9 w-9 rounded-xl" emblemClassName="w-6" />
            <span className="text-sm font-black tracking-tight">Uttar Fitness</span>
          </Link>

          <nav aria-label="Landing navigation" className="flex items-center gap-1.5 sm:gap-2">
            <a href="#features" className="hidden rounded-xl px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 lg:inline-flex">
              Why Uttar Fitness
            </a>
            <a href="#screens" className="hidden rounded-xl px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 md:inline-flex">
              Inside the app
            </a>
            <a href="#faq" className="hidden rounded-xl px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 lg:inline-flex">
              FAQ
            </a>
            <Link to="/login" className="inline-flex min-h-11 items-center whitespace-nowrap rounded-xl px-2 text-sm font-semibold hover:bg-secondary sm:px-3">
              Sign in
            </Link>
            <Link to="/demo" className="hidden h-11 items-center gap-2 rounded-xl bg-[hsl(var(--accent-solid))] px-4 text-sm font-semibold text-primary-foreground shadow-md hover:brightness-95 sm:inline-flex">
              Try demo <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </nav>
        </div>
      </header>

      <main id="main" className="relative z-10">
        {/* ── Hero ─────────────────────────────────────────────── */}
        <section className="mx-auto max-w-6xl px-4 pb-16 pt-[calc(7rem+var(--safe-top))] sm:px-6 sm:pb-20 sm:pt-[calc(9rem+var(--safe-top))] lg:pb-28">
          <div className="mx-auto max-w-3xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-card/60 px-3 py-1.5 text-[11px] font-semibold text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
              Built for real life
              <span className="h-3 w-px bg-border" aria-hidden="true" />
              <span className="text-accent-ink">Optional Uttar Pro</span>
            </span>

            <h1 className="mt-6 text-balance text-[clamp(2rem,11vw,2.75rem)] font-black leading-[0.96] tracking-[-0.045em] sm:text-6xl lg:text-[4.3rem]">
              Your all-in-one
              <span className="mt-1 block text-accent-ink">fitness app.</span>
            </h1>

            <p className="mx-auto mt-6 max-w-2xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
              Follow each set with timers, rest breaks and optional voice cues. Track your meals, sleep and progress in the same place.
            </p>

            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row sm:items-center">
              <Link to="/demo" className={`group ${PRIMARY_BUTTON} h-14 px-7 text-base sm:min-w-[264px]`}>
                Try the 2-minute demo
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <GoogleSignInButton className="sm:w-auto" label="Continue with Google" variant="outline" />
            </div>

            <StoreButtons
              className="mt-5 justify-center"
              iosContext={iosContext}
              onShowInstall={() => setIosInstallOpen(true)}
            />

            <p className="mx-auto mt-4 text-xs text-muted-foreground">
              Try the demo without an account
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[11px] font-medium text-muted-foreground">
              {['Workouts', 'Weekly plan', 'Nutrition', 'Sleep & recovery', 'Uttar AI', 'Friend groups', 'Private check-ins'].map((item) => (
                <span key={item} className="inline-flex items-center gap-1.5">
                  <Check className="h-3 w-3 text-accent-ink" /> {item}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* ── App preview ──────────────────────────────────────── */}
        <section aria-label="App preview" className="mx-auto max-w-6xl px-4 pb-6 sm:px-6">
          <Reveal>
            <div className="mx-auto max-w-3xl text-center">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-accent-ink">See it in action</p>
              <h2 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">A quick look at Uttar Fitness</h2>
              <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">From planning workouts to tracking progress, everything is built to feel simple and clear.</p>
            </div>
            <div className="mx-auto mt-6 max-w-4xl overflow-hidden rounded-2xl border border-border/50 bg-black shadow-xl shadow-black/10">
              <div className="aspect-video">
                <iframe
                  className="h-full w-full"
                  src="https://www.youtube-nocookie.com/embed/O6sR44NceGc?rel=0&modestbranding=1"
                  title="Uttar Fitness app preview"
                  loading="lazy"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allowFullScreen
                />
              </div>
            </div>
          </Reveal>

          <Reveal delay={0.05}>
            <div className="mt-6 -mx-4 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <div className="flex w-max gap-3 sm:gap-4">
                {STORE_SHOTS.map(({ src, alt }) => (
                  <img
                    key={src}
                    src={src}
                    alt={alt}
                    width={540}
                    height={960}
                    loading="lazy"
                    className="h-[320px] w-auto shrink-0 rounded-[1.4rem] border border-border/50 bg-card shadow-lg shadow-black/5 sm:h-[400px]"
                  />
                ))}
              </div>
            </div>
          </Reveal>
        </section>

        {/* ── Trust strip ───────────────────────────────────────── */}
        <section aria-label="Why start with Uttar Fitness" className="mx-auto max-w-6xl px-4 pb-4 sm:px-6">
          <Reveal>
            <div className="grid grid-cols-2 gap-2 rounded-2xl border border-border/50 bg-card/40 p-2 sm:grid-cols-4 sm:divide-x sm:divide-border/40 sm:gap-0">
              {TRUST.map(({ icon: Icon, title, copy }) => (
                <div key={title} className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 sm:rounded-none">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-accent-ink">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold leading-tight">{title}</p>
                    <p className="mt-0.5 text-[10px] leading-snug text-muted-foreground">{copy}</p>
                  </div>
                </div>
              ))}
            </div>
          </Reveal>
        </section>

        {/* ── Features ──────────────────────────────────────────── */}
        <section id="features" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-16 sm:px-6 sm:py-24">
          <Reveal>
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-accent-ink">The whole picture</p>
            <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <h2 className="max-w-2xl text-balance text-3xl font-black leading-[1.05] tracking-[-0.035em] sm:text-4xl lg:text-5xl">
                Everything you need to keep going.
              </h2>
              <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
                One core loop — train, recover, repeat. The guided workout player leads; everything else supports it instead of competing for attention.
              </p>
            </div>
          </Reveal>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, copy, detail }, index) => (
              <Reveal key={title} delay={index * 0.05}>
                <article className="group h-full rounded-3xl border border-border/50 bg-card/55 p-6 transition-all duration-300 hover:-translate-y-1 hover:border-primary/30 hover:bg-card/70 hover:shadow-xl hover:shadow-primary/5">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-accent-ink transition-transform duration-300 group-hover:scale-105">
                    <Icon className="h-5 w-5" />
                  </span>
                  <h3 className="mt-5 text-base font-bold">{title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{copy}</p>
                  <p className="mt-4 text-xs font-semibold text-accent-ink">{detail}</p>
                </article>
              </Reveal>
            ))}
          </div>
        </section>

        {/* ── Built for real life ───────────────────────────────── */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
          <Reveal>
            <div className="grid gap-10 lg:grid-cols-[0.95fr_1.05fr] lg:items-center">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-accent-ink">Built for real life</p>
                <h2 className="mt-3 max-w-xl text-balance text-3xl font-black leading-[1.05] tracking-[-0.035em] sm:text-4xl lg:text-5xl">
                  Plans bend. Streaks survive. You keep going.
                </h2>
                <p className="mt-4 max-w-lg text-sm leading-relaxed text-muted-foreground sm:text-base">
                  Most fitness apps assume a perfect week. Uttar Fitness is built for the 6am session, the lunch-break workout, the travel week, and the days you&rsquo;d rather skip.
                </p>

                <div className="mt-7 space-y-3">
                  {REAL_LIFE.map(({ icon: Icon, title, copy }) => (
                    <div key={title} className="flex gap-3 rounded-2xl border border-border/50 bg-card/40 p-3.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-accent-ink">
                        <Icon className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-sm font-bold leading-snug">{title}</p>
                        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{copy}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="relative">
                <div aria-hidden="true" className="absolute -inset-6 rounded-[2.5rem] bg-primary/10 blur-3xl" />
                <div className="relative rounded-3xl border border-border/60 bg-card/80 p-5 shadow-2xl sm:p-6">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">This week</p>
                      <p className="mt-1 text-sm font-bold">Still on track</p>
                    </div>
                    <span className="flex shrink-0 items-center gap-1 rounded-full bg-orange-500/10 px-2.5 py-1 text-[10px] font-bold text-orange-400">
                      <Flame className="h-3 w-3" /> 7 day streak
                    </span>
                  </div>

                  <div className="mt-5 grid grid-cols-7 gap-1.5">
                    {REAL_WEEK.map(({ day, label, state }) => (
                      <div key={`${day}-${label}`} className={`flex min-w-0 flex-col items-center gap-1 rounded-xl border px-0.5 py-2 ${WEEK_STYLES[state]}`}>
                        <span className="text-[8px] font-bold uppercase opacity-70">{day}</span>
                        <span className="flex h-5 w-5 items-center justify-center">
                          {state === 'done' && <Check className="h-3 w-3" />}
                          {state === 'rest' && <span className="h-1 w-1 rounded-full bg-current opacity-50" />}
                          {state === 'moved' && <CalendarClock className="h-3 w-3" />}
                          {state === 'planned' && <Play className="h-2.5 w-2.5 fill-current" />}
                        </span>
                        <span className="max-w-full truncate text-[7px] font-semibold leading-none">{label}</span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-400/25 bg-amber-400/10 p-3">
                    <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                    <div>
                      <p className="text-[11px] font-semibold">Legs moved to Saturday</p>
                      <p className="mt-0.5 text-[10px] leading-relaxed text-foreground/75">Your streak is safe. The rest of the week adjusted around it.</p>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-3 divide-x divide-border/40 rounded-xl border border-border/40 bg-background/40 py-3 text-center">
                    {[['4', 'sessions'], ['128', 'minutes'], ['1', 'new PR']].map(([value, label]) => (
                      <div key={label}>
                        <p className="text-base font-black tabular-nums leading-none">{value}</p>
                        <p className="mt-1 text-[9px] text-muted-foreground">{label}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </Reveal>
        </section>

        {/* ── Screens ───────────────────────────────────────────── */}
        <section id="screens" className="mx-auto max-w-[1440px] scroll-mt-24 px-4 py-16 sm:px-6 sm:py-24">
          <Reveal>
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-accent-ink">Inside the app</p>
            <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <h2 className="max-w-2xl text-balance text-3xl font-black leading-[1.05] tracking-[-0.035em] sm:text-4xl lg:text-5xl">
                Built to be used, not admired.
              </h2>
              <Link to="/demo" className="inline-flex items-center gap-2 py-1.5 text-sm font-semibold text-accent-ink transition-opacity hover:opacity-80">
                Tap through the demo <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
              A quick look at the screens you&rsquo;ll live in: your home, health and stats, the workout library, and your profile. It drifts on its own — swipe or drag to explore at your pace.
            </p>
          </Reveal>

          <div className="mt-10">
            <AppShowreel />
          </div>
        </section>

        {/* ── How it works ──────────────────────────────────────── */}
        <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
          <Reveal>
            <div className="rounded-[2rem] border border-border/50 bg-card/45 p-6 sm:p-10">
              <div className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:items-center">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-accent-ink">Three steps</p>
                  <h2 className="mt-3 text-balance text-3xl font-black leading-[1.05] tracking-[-0.035em] sm:text-4xl">
                    Start in under a minute.
                  </h2>
                  <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted-foreground">
                    No onboarding maze. No blank dashboard. Sign in, choose how you train, and get a week you can actually follow.
                  </p>
                </div>
                <ol className="grid gap-3 sm:grid-cols-3">
                  {STEPS.map(({ title, copy }, index) => (
                    <li key={title} className="rounded-2xl border border-border/50 bg-background/40 p-4">
                      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[hsl(var(--accent-solid))] text-[11px] font-bold text-primary-foreground">
                        {index + 1}
                      </span>
                      <p className="mt-3 text-sm font-bold leading-snug">{title}</p>
                      <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{copy}</p>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </Reveal>
        </section>

        {/* ── FAQ ───────────────────────────────────────────────── */}
        <section id="faq" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-16 sm:px-6 sm:py-24">
          <Reveal>
            <div className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:gap-14">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-accent-ink">Questions, answered</p>
                <h2 className="mt-3 max-w-sm text-balance text-3xl font-black leading-[1.05] tracking-[-0.035em] sm:text-4xl">
                  Everything you might be wondering.
                </h2>
                <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted-foreground">
                  Still not sure? The demo is the fastest way to see whether Uttar Fitness fits the way you train.
                </p>
                <Link to="/demo" className="mt-5 inline-flex items-center gap-2 py-1.5 text-sm font-semibold text-accent-ink transition-opacity hover:opacity-80">
                  Try the demo <ArrowRight className="h-4 w-4" />
                </Link>
              </div>

              <div className="overflow-hidden rounded-3xl border border-border/50 bg-card/50">
                {FAQS.map(({ q, a }) => (
                  <details key={q} className="group border-b border-border/40 last:border-0">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-sm font-semibold transition-colors hover:bg-secondary/40 sm:px-6 sm:py-5 [&::-webkit-details-marker]:hidden">
                      {q}
                      <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
                    </summary>
                    <p className="px-5 pb-5 text-sm leading-relaxed text-muted-foreground sm:px-6">{a}</p>
                  </details>
                ))}
              </div>
            </div>
          </Reveal>
        </section>

        {/* ── Demo CTA ──────────────────────────────────────────── */}
        <section id="demo" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-16 sm:px-6 sm:py-24">
          <Reveal>
            <div className="relative overflow-hidden rounded-[2rem] border border-primary/20 bg-card/55 p-6 sm:p-10 lg:p-12">
              <div aria-hidden="true" className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-primary/20 blur-[100px]" />
              <div aria-hidden="true" className="absolute -bottom-32 left-10 h-64 w-64 rounded-full bg-primary/10 blur-[90px]" />

              <div className="relative grid gap-10 lg:grid-cols-[1fr_280px] lg:items-center">
                <div>
                  <span className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1.5 text-[11px] font-bold text-accent-ink">
                    <Play className="h-3 w-3 fill-current" /> Try before you sign up
                  </span>
                  <h2 className="mt-4 text-balance text-3xl font-black leading-[1.02] tracking-[-0.035em] sm:text-4xl lg:text-5xl">
                    Kick the tires. No account needed.
                  </h2>
                  <p className="mt-4 max-w-lg text-sm leading-relaxed text-muted-foreground sm:text-base">
                    Open the live demo and tap through a sample day: complete a workout, browse the workout library, flip between health and stats, and switch themes. Nothing is saved until you create an account.
                  </p>
                  <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
                    <Link to="/demo" className={`group ${PRIMARY_BUTTON}`}>
                      Open the demo
                      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                    </Link>
                    <Link to="/login" className={SECONDARY_BUTTON}>
                      Create an account
                    </Link>
                  </div>
                  <p className="mt-4 text-xs text-muted-foreground">
                    Takes about two minutes to look around. Sign in only when you want to keep your data.
                  </p>
                </div>

                <div className="relative mx-auto w-full max-w-[280px]">
                  <div aria-hidden="true" className="absolute inset-8 rounded-full bg-primary/20 blur-3xl" />
                  <div className="relative mx-auto w-full max-w-[260px]">
                    <PhoneFrame label="Preview of the Uttar Fitness workout library" active="workouts">
                      <WorkoutsMock />
                    </PhoneFrame>
                  </div>
                </div>
              </div>
            </div>
          </Reveal>
        </section>

        {/* ── Final CTA ─────────────────────────────────────────── */}
        <section className="mx-auto max-w-6xl px-4 pb-20 pt-4 text-center sm:px-6">
          <Reveal>
            <div className="flex flex-col items-center">
              <BrandMark className="h-14 w-14 rounded-2xl shadow-xl" emblemClassName="w-10" />
              <h2 className="mt-5 text-balance text-3xl font-black leading-[1.05] tracking-[-0.035em] sm:text-4xl">
                Your next week starts here.
              </h2>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
                Direct your greatness. Uttar Fitness keeps the plan, the proof, and the next step in one place.
              </p>
              <div className="mt-6 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
                <Link to="/demo" className={`group ${PRIMARY_BUTTON}`}>
                  Try the 2-minute demo
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
                <Link to="/login" className={SECONDARY_BUTTON}>
                  Continue with Google
                </Link>
              </div>
              <StoreButtons
                className="mt-5 justify-center"
                iosContext={iosContext}
                onShowInstall={() => setIosInstallOpen(true)}
              />
              <p className="mt-4 text-xs text-muted-foreground">
                Optional Uttar Pro subscription · Works offline
              </p>
            </div>
          </Reveal>
        </section>
      </main>

      <MobileCta />

      <footer className="relative z-10 border-t border-border/40 bg-background/50">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-10 sm:px-6 sm:pb-10 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <BrandMark className="h-9 w-9 rounded-xl" emblemClassName="w-6" />
            <div>
              <p className="text-sm font-black tracking-tight">Uttar Fitness</p>
              <p className="text-[11px] text-muted-foreground">Direct Your Greatness, Live Uttar</p>
            </div>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-muted-foreground">
            <a href="#features" className="py-1.5 transition-colors hover:text-foreground">Why Uttar Fitness</a>
            <a href="#faq" className="py-1.5 transition-colors hover:text-foreground">FAQ</a>
            <Link to="/demo" className="py-1.5 transition-colors hover:text-foreground">Demo</Link>
            <Link to="/login" className="py-1.5 transition-colors hover:text-foreground">Sign in</Link>
            <Link to="/changelog" className="py-1.5 transition-colors hover:text-foreground">Changelog</Link>
            <Link to="/status" className="py-1.5 transition-colors hover:text-foreground">Status</Link>
            <Link to="/privacy" className="py-1.5 transition-colors hover:text-foreground">Privacy</Link>
            <Link to="/terms" className="py-1.5 transition-colors hover:text-foreground">Terms</Link>
          </nav>
          <p className="text-[11px] text-muted-foreground">© {new Date().getFullYear()} Uttar Fitness</p>
        </div>
      </footer>

      <IOSInstallSheet
        open={iosInstallOpen}
        onClose={() => setIosInstallOpen(false)}
        context={iosContext}
      />
    </div>
  )
}
