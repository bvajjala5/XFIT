import { navigateBack } from '@/lib/navigateBack'
import { useCallback, useEffect, useState } from 'react';
import { Footprints, X, ChevronLeft } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { useAuth } from '@/lib/AuthContext'
import { useCalorieProfile } from '@/hooks/useCalorieProfile'
import RunTracker from '@/components/run/RunTracker'
import RunSummary from '@/components/run/RunSummary'
import CsvImportDialog from '@/components/run/CsvImportDialog'
import { motion, AnimatePresence } from 'framer-motion'

export default function Run() {
  const { user, userData } = useAuth()
  const calorieProfile = useCalorieProfile(userData)
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const [summary, setSummary] = useState(null)
  const [importOpen, setImportOpen] = useState(() => searchParams.get('import') === '1')
  const [runActive, setRunActive] = useState(false)
  const [exitConfirming, setExitConfirming] = useState(false)
  const distanceUnit = userData?.distance_unit || 'miles'

  // The title belongs to the idle screen. Once a run starts, the map and stats
  // need the whole viewport, so hide it until the tracker resets.
  const handleStatusChange = useCallback((next) => setRunActive(next !== 'idle'), [])

  function handleComplete(runSummary) {
    setSummary(runSummary)
  }

  function handleClose() {
    setSummary(null)
  }

  function leaveRun() {
    setSummary(null)
    setExitConfirming(false)
    // A real navigation from Home, Workouts or Profile returns to that screen.
    // A direct/open-in-new-tab visit has no history entry to go back to.
    navigateBack(navigate, '/home')
  }

  function requestExit() {
    // Idle has nothing to lose, so it closes instantly. A running or finished
    // run gets a confirmation because leaving discards unsaved progress.
    if (summary?.saved || (!runActive && !summary)) {
      leaveRun()
      return
    }
    setExitConfirming(true)
  }

  useEffect(() => {
    const onNativeBack = () => requestExit();
    window.addEventListener('xfit-native-back', onNativeBack);
    return () => window.removeEventListener('xfit-native-back', onNativeBack);
  });

  return (
    <div className="h-dvh-screen w-full bg-background flex flex-col overflow-hidden">
      <AnimatePresence>
        {!runActive && (
          <div className="absolute top-0 left-0 right-0 z-20 max-w-2xl mx-auto w-full pointer-events-none pt-[calc(1rem+var(--safe-top))] pb-4 pl-[calc(1rem+env(safe-area-inset-left))] pr-[calc(1rem+env(safe-area-inset-right))] md:pt-[calc(2rem+var(--safe-top))] md:pb-8 md:pl-[calc(2rem+env(safe-area-inset-left))] md:pr-[calc(2rem+env(safe-area-inset-right))]">
            <div className="pointer-events-auto relative text-center">
              <button type="button" onClick={requestExit} aria-label="Back"
                className="icon-button absolute left-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-foreground shadow-lg">
                <ChevronLeft className="w-6 h-6" />
              </button>
              <h1 className="text-2xl font-bold flex items-center justify-center gap-2 text-foreground drop-shadow-sm">
                <Footprints className="w-6 h-6 text-accent-ink" /> Run Tracker
              </h1>
              <p className="text-muted-foreground text-sm mt-0.5">GPS tracking, pace, splits &amp; more</p>
            </div>
          </div>
        )}
      </AnimatePresence>

      {runActive && (
        <div className="absolute right-[max(1rem,env(safe-area-inset-right))] top-[max(1rem,var(--safe-top))] z-40 md:right-[max(2rem,env(safe-area-inset-right))] md:top-[max(2rem,var(--safe-top))]">
          <button
            type="button"
            onClick={requestExit}
            aria-label="Leave run tracker"
            title="Leave"
            className="icon-button h-11 w-11 rounded-full text-foreground shadow-lg"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      )}

      <AnimatePresence mode="wait">
        {summary ? (
          <motion.div key="summary" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="absolute inset-0 z-30 flex items-center justify-center overflow-y-auto overscroll-contain pt-[calc(1rem+var(--safe-top))] pb-[calc(1rem+env(safe-area-inset-bottom))] pl-[calc(1rem+env(safe-area-inset-left))] pr-[calc(1rem+env(safe-area-inset-right))] bg-background/90 backdrop-blur-md md:pt-[calc(2rem+var(--safe-top))] md:pb-[calc(2rem+env(safe-area-inset-bottom))] md:pl-[calc(2rem+env(safe-area-inset-left))] md:pr-[calc(2rem+env(safe-area-inset-right))]">
            <div className="my-auto w-full max-w-md">
              <RunSummary summary={summary} userId={user?.uid} unit={distanceUnit} onClose={handleClose}
                onSaved={() => setSummary(current => current === summary ? { ...current, saved: true } : current)} />
            </div>
          </motion.div>
        ) : (
          <motion.div key="tracker" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex-1 w-full h-full relative">
            <RunTracker onComplete={handleComplete} onStatusChange={handleStatusChange} fullScreen={true} unit={distanceUnit} calorieProfile={calorieProfile} />
          </motion.div>
        )}
      </AnimatePresence>

      <CsvImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        userId={user?.uid}
        unit={distanceUnit}
      />

      <AlertDialog open={exitConfirming} onOpenChange={setExitConfirming}>
        <AlertDialogContent className="bg-card border-border">
          <AlertDialogHeader>
            <AlertDialogTitle>Leave the run tracker?</AlertDialogTitle>
            <AlertDialogDescription>
              {summary
                ? 'This run has not been saved yet. Going back now will discard the summary.'
                : 'Your current run will be discarded and you’ll return to the screen you came from.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-xl">{summary ? 'Keep summary' : 'Keep running'}</AlertDialogCancel>
            <AlertDialogAction className="rounded-xl" onClick={leaveRun}>Leave tracker</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
