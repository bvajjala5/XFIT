import useAutoTheme from '@/hooks/useAutoTheme'
import { Fragment, Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '@/lib/AuthContext'
import AppLayout from '@/components/layout/AppLayout'
import ScrollToTop from '@/components/layout/ScrollToTop'
import NotFound from '@/components/shared/NotFound'
import ProfileSheet from '@/components/layout/ProfileSheet'
import { TourHost } from '@/components/home/GuidedTour';
import { useQueryClient } from '@tanstack/react-query'
import { restoreProPurchases, isPlayBillingAvailable } from '@/lib/playBilling'
import { refreshProPlan } from '@/lib/proPlanRefresh'
import BadgeWatcher from '@/components/shared/BadgeWatcher';
import CelebrationHost from '@/components/shared/CelebrationHost';
import Login from '@/pages/Login'
import VerifyEmail from '@/pages/VerifyEmail'
import Landing from '@/pages/Landing'
import BrandLoader from '@/components/brand/BrandLoader'
import { hasSessionHint } from '@/lib/session'
import { needsEmailVerification } from '@/lib/emailAuth'
import { isNativeApp } from '@/lib/platform'
import { hasHealthConnection } from '@/lib/healthSync'
import { maybeAutoSyncHealth } from '@/lib/healthSyncRunner'
import { initNativeBackButton } from '@/lib/nativeApp'

const Home = lazy(() => import('@/pages/Home'))
const WorkoutsAndRun = lazy(() => import('@/pages/WorkoutsAndRun'))
const WeeklyPlan = lazy(() => import('@/pages/WeeklyPlan'))
const WorkoutDetail = lazy(() => import('@/pages/WorkoutDetail'))
const WorkoutPlayer = lazy(() => import('@/pages/WorkoutPlayer'))
const Achievements = lazy(() => import('@/pages/Achievements'))
const Insights = lazy(() => import('@/pages/Insights'))
const CustomWorkoutBuilder = lazy(() => import('@/pages/CustomWorkoutBuilder'))
const ManualWorkoutBuilder = lazy(() => import('@/pages/ManualWorkoutBuilder'))
const Privacy = lazy(() => import('@/pages/Privacy'))
const VitalDemo = lazy(() => import('@/pages/VitalDemo'))
const Terms = lazy(() => import('@/pages/Terms'))
const Changelog = lazy(() => import('@/pages/Changelog'))
const Status = lazy(() => import('@/pages/Status'))
const PersonalRecords = lazy(() => import('@/pages/PersonalRecords'))
const WorkoutHistory = lazy(() => import('@/pages/WorkoutHistory'))
const Community = lazy(() => import('@/pages/Community'))
const Ranks = lazy(() => import('@/pages/Ranks'))
const FocusMode = lazy(() => import('@/pages/FocusMode'))
const Run = lazy(() => import('@/pages/Run'))
const Demo = lazy(() => import('@/pages/Demo'))

function LoadingScreen() {
  return (
    <div className="min-h-dvh-screen flex items-center justify-center bg-background">
      <BrandLoader size="lg" />
    </div>
  )
}

function AuthGuard({ children }) {
  const { user, loading, ensureAuth } = useAuth()
  // A protected route is the first auth-needing screen for a visitor without a
  // session hint; start the restore here rather than on the landing page.
  useEffect(() => { ensureAuth() }, [ensureAuth])
  if (loading) return <LoadingScreen />
  if (!user) return <Navigate to="/login" replace />
  if (needsEmailVerification(user)) return <Navigate to="/verify-email" replace />
  return children
}

function VerifyEmailRoute() {
  const { user, loading, ensureAuth } = useAuth()
  useEffect(() => { ensureAuth() }, [ensureAuth])
  if (loading) return <LoadingScreen />
  if (!user) return <Navigate to="/login" replace />
  if (!needsEmailVerification(user)) return <Navigate to="/home" replace />
  return <VerifyEmail />
}

/**
 * `/` is the public pitch. Returning users are sent straight to the dashboard
 * so they never see the marketing page again. Visitors with a remembered
 * session see the branded loader for the moment Firebase takes to restore it,
 * which avoids flashing the landing page at a signed-in user.
 */
function PublicHome() {
  const { user, loading } = useAuth()
  const [sessionHint] = useState(hasSessionHint)

  // The packaged app is a fitness app, not a marketing site. Signed-out users
  // start at /login; the public website keeps its landing page.
  if (isNativeApp()) {
    if (loading) return <LoadingScreen />
    return <Navigate to={user ? '/home' : '/login'} replace />
  }

  if (loading && sessionHint) return <LoadingScreen />
  if (user) return <Navigate to={needsEmailVerification(user) ? '/verify-email' : '/home'} replace />
  return <Landing />
}

/**
 * Refresh stale metrics only after the signed-in profile and this device
 * both confirm an active health connection.
 */
function HealthAutoSync() {
  const { user, userData, updateUserData } = useAuth()
  const queryClient = useQueryClient()
  const startedFor = useRef(null)
  const uid = user?.uid
  const gated = !uid || user?.isOfflineStub || needsEmailVerification(user) || userData?.id !== uid || !hasHealthConnection(userData)
  useEffect(() => {
    if (gated) { startedFor.current = null; return }
    if (startedFor.current === uid) return
    startedFor.current = uid
    void maybeAutoSyncHealth(uid, { updateUser: updateUserData })
      .then((result) => {
        if (result?.status !== 'written') return
        queryClient.invalidateQueries({ queryKey: ['health-log-today', uid] })
        queryClient.invalidateQueries({ queryKey: ['health-logs-week', uid] })
        queryClient.invalidateQueries({ queryKey: ['external-workouts', uid] })
        queryClient.invalidateQueries({ queryKey: ['goal-context', uid] })
        queryClient.invalidateQueries({ queryKey: ['weight-logs', uid] })
      })
      .catch(() => { startedFor.current = null })
  }, [uid, updateUserData, gated, queryClient])
  return null
}

/**
 * Re-verify Google Play purchases on app start/login so renewals, restores,
 * and subscriptions bought on another device keep the server entitlement fresh.
 */
function ProPurchaseSync() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const startedFor = useRef(null)
  const uid = user?.uid
  const gated = !uid || user?.isOfflineStub || needsEmailVerification(user) || !isPlayBillingAvailable()
  useEffect(() => {
    if (gated) { startedFor.current = null; return }
    if (startedFor.current === uid) return
    startedFor.current = uid
    let cancelled = false
    restoreProPurchases()
      .then((result) => {
        if (!cancelled && result?.restored && result?.verified) void refreshProPlan(queryClient, uid)
      })
      .catch(() => { if (!cancelled) startedFor.current = null })
    return () => { cancelled = true }
  }, [uid, queryClient, gated])
  return null
}

function PageLoader() {
  return (
    <div className="flex items-center justify-center h-64">
      <BrandLoader size="md" />
    </div>
  )
}

/**
 * Screens that belong to Profile (Focus Mode, Workout History, Personal
 * Records) render without the app chrome: no bottom tab bar and no desktop
 * sidebar. Their own back arrow returns to the full-screen Profile sheet.
 */
function ProfileSubPage({ children }) {
  return (
    <div className="min-h-dvh-screen bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <Suspense fallback={<PageLoader />}>{children}</Suspense>
    </div>
  )
}

/** Old /health deep links now live under Insights, keeping the Health section. */
function HealthRedirect() {
  const { search } = useLocation()
  const tab = new URLSearchParams(search).get('tab')
  const suffix = tab && tab !== 'overview' ? `?tab=${encodeURIComponent(tab)}` : ''
  return <Navigate to={`/insights${suffix}`} replace />
}

function NativeBackHandler() {
  const navigate = useNavigate()
  const location = useLocation()
  const locationRef = useRef(location.pathname)
  useEffect(() => { locationRef.current = location.pathname }, [location.pathname])
  useEffect(() => initNativeBackButton(navigate, () => locationRef.current), [navigate])
  return null
}

export default function App() {
  const { user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  // Avatar links pass the current location so Profile can open as a sheet
  // while the previous tab stays mounted underneath.
  const backgroundLocation = location.state?.backgroundLocation
  const path = location.pathname.replace(/\/+$/, '') || '/'
  const preview = path === '/' || path === '/demo'
  const personal = !preview && path !== '/login' && path !== '/verify-email' && user && !needsEmailVerification(user)
  useAutoTheme(personal ? user.uid : null, preview)
  return (
    <Fragment key={user?.uid}>
      <NativeBackHandler />
      <ScrollToTop />
      <ProPurchaseSync />
      <HealthAutoSync />
      <Routes location={backgroundLocation || location}>
        <Route path="/" element={<PublicHome />} />
        <Route path="/login" element={user ? <Navigate to={needsEmailVerification(user) ? '/verify-email' : '/home'} replace /> : <Login />} />
        <Route path="/verify-email" element={<VerifyEmailRoute />} />
        <Route path="/demo" element={<Suspense fallback={<LoadingScreen />}><Demo /></Suspense>} />

        {/* Public legal pages, linked from the landing page before sign-in. */}
        <Route path="/privacy" element={<Suspense fallback={<LoadingScreen />}><Privacy /></Suspense>} />
        <Route path="/terms" element={<Suspense fallback={<LoadingScreen />}><Terms /></Suspense>} />
        <Route path="/changelog" element={<Suspense fallback={<LoadingScreen />}><Changelog /></Suspense>} />
        <Route path="/status" element={<Suspense fallback={<LoadingScreen />}><Status /></Suspense>} />

        {/* Preview page for Vital Animations free pack (480p default; website only). */}
        <Route path="/vital-demo" element={<Suspense fallback={<LoadingScreen />}><VitalDemo /></Suspense>} />

        {/* Profile always opens as the full-screen sheet, wherever it is opened from. */}
        <Route path="/profile" element={null} />

        {/* Full-screen pages */}
        <Route path="/player/:id" element={
          <AuthGuard><Suspense fallback={<LoadingScreen />}><WorkoutPlayer /></Suspense></AuthGuard>
        } />
        <Route path="/player/custom/:id" element={
          <AuthGuard><Suspense fallback={<LoadingScreen />}><WorkoutPlayer isCustom /></Suspense></AuthGuard>
        } />
        <Route path="/run" element={
          <AuthGuard><Suspense fallback={<LoadingScreen />}><Run /></Suspense></AuthGuard>
        } />

        {/* Profile sub-pages: full-screen, no tab bar, back arrow to Profile. */}
        <Route path="/focus" element={
          <AuthGuard><ProfileSubPage><FocusMode /></ProfileSubPage></AuthGuard>
        } />
        <Route path="/history" element={
          <AuthGuard><ProfileSubPage><WorkoutHistory /></ProfileSubPage></AuthGuard>
        } />
        <Route path="/records" element={
          <AuthGuard><ProfileSubPage><PersonalRecords /></ProfileSubPage></AuthGuard>
        } />

        {/* App pages with layout */}
        <Route element={<AuthGuard><AppLayout /></AuthGuard>}>
        <Route path="home" element={<Suspense fallback={<PageLoader />}><Home /></Suspense>} />
        <Route path="workouts" element={<Suspense fallback={<PageLoader />}><WorkoutsAndRun /></Suspense>} />
        <Route path="workouts/:id" element={<Suspense fallback={<PageLoader />}><WorkoutDetail /></Suspense>} />
        <Route path="plan" element={<Suspense fallback={<PageLoader />}><WeeklyPlan /></Suspense>} />
        <Route path="achievements" element={<Suspense fallback={<PageLoader />}><Achievements /></Suspense>} />
        <Route path="insights" element={<Suspense fallback={<PageLoader />}><Insights /></Suspense>} />
        <Route path="health" element={<HealthRedirect />} />
        <Route path="builder" element={<Suspense fallback={<PageLoader />}><CustomWorkoutBuilder /></Suspense>} />
        <Route path="builder/manual" element={<Suspense fallback={<PageLoader />}><ManualWorkoutBuilder /></Suspense>} />
        {/* Uttar AI is a pop-up. Old AI links open the coach; there is no upgrade screen. */}
        <Route path="ai" element={<Navigate to="/home" replace state={{ openAI: true }} />} />
        <Route path="ai-upgrade" element={<Navigate to="/home" replace state={{ openAI: true }} />} />
        {/* Redirects for old routes */}
        <Route path="ranks" element={<Suspense fallback={<PageLoader />}><Ranks /></Suspense>} />
        <Route path="stats" element={<Navigate to="/insights?view=stats" replace />} />
        <Route path="leaderboard" element={<Navigate to="/home" replace />} />
        <Route path="friends" element={<Navigate to="/profile" replace />} />
        <Route path="progress" element={<Navigate to="/home" replace />} />
        <Route path="community" element={<Suspense fallback={<PageLoader />}><Community /></Suspense>} />
        <Route path="*" element={<NotFound title="Page not found" message="That page doesn’t exist. It may have moved or been removed." />} />
        </Route>
      </Routes>

      {location.pathname === '/profile' && (
        <Routes>
          <Route path="/profile" element={
            <AuthGuard>
              <ProfileSheet onClose={() => (backgroundLocation ? navigate(-1) : navigate('/home'))} />
            </AuthGuard>
          } />
        </Routes>
      )}
      <BadgeWatcher />
      <TourHost />
      <CelebrationHost />
    </Fragment>
  )
}
