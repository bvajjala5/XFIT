import React, { useEffect } from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import ErrorBoundary from './components/ErrorBoundary'
import './index.css'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance as queryClient } from '@/lib/query-client'
import { AuthProvider, useAuth } from '@/lib/AuthContext'
import { BrowserRouter } from 'react-router-dom'
import { Toaster } from 'sonner'
import { applyResolvedTheme, getThemeMode, resolveTheme } from '@/lib/theme'
import { applyAccent, getAccent } from '@/lib/accent'
import { getPublicWallpaper } from '@/lib/publicWallpaper'
import { applyNativePlatformClass } from '@/lib/platform'
import { registerSW } from 'virtual:pwa-register'
import { initNativeApp } from '@/lib/nativeApp'
import { needsEmailVerification } from '@/lib/emailAuth'

// Android's WebView can report a zero top inset while still painting under the
// status bar. Do this before React paints so the first frame is already spaced.
applyNativePlatformClass()

// Match the inline boot script: Login always paints Alabaster, the landing and
// demo pages follow the shared preview mode (which may be Auto), and the
// signed-in app uses the saved mode. Keeping both in sync avoids a flash
// between the static shell and the first React paint.
const publicPath = window.location.pathname.replace(/\/+$/, '') || '/'
const isDemoPage = publicPath === '/' || publicPath === '/demo'
const initialTheme = publicPath === '/login'
  ? 'alabaster'
  : isDemoPage ? getPublicWallpaper() : resolveTheme(getThemeMode())
applyResolvedTheme(initialTheme)
// Public pages keep the neutral preview accent; the signed-in app uses the
// saved preset. This matches the inline boot script before React mounts.
applyAccent(isDemoPage || publicPath === '/login' ? 'neutral' : getAccent())

// Configure native status bar / platform affordances (no-op on web).
void initNativeApp()

// Register the PWA worker after the page has loaded so it never competes with
// the critical rendering path. registerSW() is the plugin's own entry point:
// with registerType 'autoUpdate' it reloads the page once a new worker takes
// over, so returning visitors never keep a stale shell from the previous build.
if (import.meta.env.PROD) {
  window.addEventListener('load', () => {
    registerSW({ immediate: true })
  }, { once: true })
}

const container = document.getElementById('root')
const boot = document.getElementById('boot')

// One app-open count per page load, emitted once the restored session is
// available. The analytics module is imported lazily so anonymous visitors do
// not download the Auth/Firestore SDKs just to render the landing page.
let appOpenedTracked = false
function AppOpenTracker() {
  const { user, loading } = useAuth()
  useEffect(() => {
    if (appOpenedTracked || loading || !user || needsEmailVerification(user)) return
    appOpenedTracked = true
    void import('@/lib/usageAnalytics')
      .then(({ track }) => track('app_opened'))
      .catch(() => {})
  }, [user, loading])
  return null
}

function hideBoot() {
  if (!boot) return
  // Keep the node in the document: it already painted the first frame and is
  // the LCP candidate. Hiding (rather than removing) it leaves that candidate
  // addressable for metrics while keeping the DOM stable.
  boot.style.display = 'none'
  boot.setAttribute('aria-hidden', 'true')
}

ReactDOM.createRoot(container).render(
  <React.StrictMode>
    <BrowserRouter>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <AppOpenTracker />
          <ErrorBoundary>
            <App />
          </ErrorBoundary>
          <Toaster
            position="top-center"
            closeButton
            offset={{ top: 'calc(var(--safe-top, 0px) + 14px)' }}
            mobileOffset={{ top: 'calc(var(--safe-top, 0px) + 14px)', left: 12, right: 12 }}
            toastOptions={{
              classNames: {
                toast: 'rounded-2xl border border-border/60 bg-card text-foreground shadow-lg',
                title: 'text-sm font-semibold text-foreground',
                description: 'text-xs text-muted-foreground',
                success: 'text-emerald-500',
                error: 'text-rose-500',
                warning: 'text-amber-500',
                info: 'text-sky-500',
                closeButton: 'border-border/60 bg-card text-muted-foreground hover:text-foreground hover:bg-secondary',
                actionButton: 'bg-primary text-primary-foreground rounded-lg font-semibold',
                cancelButton: 'bg-secondary text-foreground rounded-lg',
              },
            }}
          />
        </AuthProvider>
      </QueryClientProvider>
    </BrowserRouter>
  </React.StrictMode>
)

// The static shell is a sibling of #root, so React mounting does not destroy
// the already-painted first frame. Hide it as soon as React commits its first
// real content so users don't perceive two separate loading screens.
let waited = 0
function revealWhenReady() {
  if (container.childElementCount > 0) {
    requestAnimationFrame(hideBoot)
    return
  }
  if (++waited > 600) {
    // Roughly 10 seconds: only hide if React never commits (e.g. a crashed
    // bundle) so visitors are not stuck on the splash forever.
    hideBoot()
    return
  }
  requestAnimationFrame(revealWhenReady)
}
requestAnimationFrame(revealWhenReady)
