import { useCallback, useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { X, Flame, Clock, Dumbbell, Sparkles } from "lucide-react";
import useFocusTrap from '@/hooks/useFocusTrap';
import { coerceDate } from '@/lib/workoutLogs';
import { localDateStr } from '@/lib/utils';
import { getHomeWeeklyTargets } from '@/lib/profileGoals';

function lastSunday(date = new Date()) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - d.getDay());
  return d;
}

export default function WeeklyRecap({ logs = [], open, onDismiss, userData = null }) {
  const navigate = useNavigate();
  const controlled = open !== undefined;
  const [show, setShow] = useState(controlled ? open : false);
  const contentRef = useRef(null);

  // Controlled mode: keep in sync with the open prop.
  const [prevOpen, setPrevOpen] = useState(open);
  if (controlled && open !== prevOpen) {
    setPrevOpen(open);
    setShow(open);
  }

  const dismiss = useCallback(() => { setShow(false); onDismiss?.(); }, [onDismiss]);

  useEffect(() => {
    if (!show) return undefined;
    const onKey = event => {
      if (event.key === 'Escape') dismiss();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [show, dismiss]);

  // Uncontrolled mode: Sundays only, once per week (keyed by last Sunday).
  useEffect(() => {
    if (controlled) return undefined;
    const today = new Date();
    if (today.getDay() !== 0) return undefined;
    const weekKey = localDateStr(lastSunday(today));
    try {
      if (localStorage.getItem('xfit_recap_shown') === weekKey) return undefined;
      localStorage.setItem('xfit_recap_shown', weekKey);
    } catch { /* storage unavailable: still show once this mount */ }
    const t = setTimeout(() => setShow(true), 2000);
    return () => clearTimeout(t);
  }, [controlled]);

  const [now] = useState(() => Date.now());
  const todayStart = new Date(new Date(now).setHours(0, 0, 0, 0));
  const weekStart = lastSunday(todayStart);
  const prevWeekStart = new Date(weekStart);
  prevWeekStart.setDate(prevWeekStart.getDate() - 7);

  const inWindow = (log, from, to) => {
    const d = coerceDate(log?.completedDate || log?.completedAt || log?.createdAt);
    return d && d >= from && d < to;
  };
  const weekLogs = logs.filter((l) => inWindow(l, weekStart, todayStart));
  const prevWeekLogs = logs.filter((l) => inWindow(l, prevWeekStart, weekStart));

  const sumMins = (arr) => Math.round(arr.reduce((s, l) => s + (Number(l.duration_seconds) || 0), 0) / 60);
  const totalMins = sumMins(weekLogs);
  const prevMins = sumMins(prevWeekLogs);
  const totalCals = Math.round(weekLogs.reduce((s, l) => s + (Number(l.calories_burned) || 0), 0));

  let targets = { workouts: 3, minutes: 150 };
  try {
    targets = getHomeWeeklyTargets(userData?.goals, typeof window !== 'undefined' ? window.localStorage : null);
  } catch { /* keep defaults */ }

  const types = new Set(weekLogs.map((l) => String(l.workout_type || l.type || l.category || '').toLowerCase()));
  let suggestion;
  if (weekLogs.length === 0 && prevWeekLogs.length === 0) {
    suggestion = 'A fresh week ahead — pick one short session to get rolling.';
  } else if (weekLogs.length < targets.workouts) {
    suggestion = `You did ${weekLogs.length} of ${targets.workouts} planned sessions — one more short session next week gets you there.`;
  } else if (totalMins < targets.minutes) {
    suggestion = `Sessions hit your goal, minutes didn't (${totalMins}/${targets.minutes}) — lengthen one session next week.`;
  } else if (!types.has('strength')) {
    suggestion = 'Goal hit, but no strength session this week — add one next week for balanced progress.';
  } else if (!types.has('mobility') && !types.has('yoga')) {
    suggestion = 'Everything was training load with no recovery work — slot in one mobility session next week.';
  } else {
    suggestion = 'Goal hit with a balanced mix — keep the same rhythm next week.';
  }

  const deltaWorkouts = weekLogs.length - prevWeekLogs.length;
  const deltaMins = totalMins - prevMins;
  const hasHistory = logs.length > 0;

  useFocusTrap(contentRef, show && hasHistory, dismiss);

  if (!show || !hasHistory) return null;

  const title = weekLogs.length === 0
    ? 'A quiet week'
    : weekLogs.length >= targets.workouts
      ? 'Goal smashed'
      : 'Your week in review';

  return createPortal(
    <AnimatePresence>
      {show && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          className="safe-p fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto overscroll-contain bg-black/70 backdrop-blur-sm p-4"
          onClick={dismiss}>
          <motion.div ref={contentRef} initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }}
            className="relative my-auto max-h-full w-full max-w-sm space-y-4 overflow-y-auto overscroll-contain rounded-3xl border border-border/50 bg-card p-5 text-center shadow-2xl focus:outline-none sm:p-7"
            role="dialog" aria-modal="true" aria-labelledby="weekly-recap-title"
            tabIndex={-1}
            onClick={event => event.stopPropagation()}>
            <button onClick={dismiss} aria-label="Close" className="absolute top-4 right-4 text-muted-foreground hover:text-foreground"><X className="w-5 h-5" /></button>
            <div className="space-y-1">
              <p className="text-xs font-bold text-accent-ink uppercase tracking-wider">Weekly recap</p>
              <h2 id="weekly-recap-title" className="text-2xl font-black">{title}</h2>
              <p className="text-muted-foreground text-sm">Here is last week in numbers</p>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {[
                { icon: Dumbbell, label: "Workouts", value: weekLogs.length, color: "text-accent-ink" },
                { icon: Clock, label: "Minutes", value: totalMins, color: "text-green-400" },
                { icon: Flame, label: "Calories", value: totalCals, color: "text-orange-400" },
              ].map(({ icon: Icon, label, value, color }) => (
                <div key={label} className="bg-secondary/30 rounded-2xl p-3 space-y-1">
                  <Icon className={`w-5 h-5 ${color} mx-auto`} />
                  <p className={`text-xl font-black ${color}`}>{value}</p>
                  <p className="text-[10px] text-muted-foreground">{label}</p>
                </div>
              ))}
            </div>
            {(prevWeekLogs.length > 0 || prevMins > 0) && (
              <p className="text-[11px] text-muted-foreground">
                vs last week: {deltaWorkouts > 0 ? '+' : ''}{deltaWorkouts} workouts · {deltaMins > 0 ? '+' : ''}{deltaMins} min
              </p>
            )}
            <div className="space-y-2 text-left">
              <p className="text-xs text-muted-foreground">
                Next week: <span className="font-semibold text-foreground">{targets.workouts} workouts · {targets.minutes} min</span>
              </p>
              <p className="flex items-start gap-2 rounded-xl bg-primary/5 p-3 text-xs leading-relaxed text-foreground/85">
                <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-ink" aria-hidden="true" />
                <span>{suggestion}</span>
              </p>
            </div>
            <div className="flex gap-2">
              <button onClick={() => { dismiss(); navigate('/insights?view=stats'); }}
                className="h-12 flex-1 rounded-2xl border border-border/60 bg-secondary/60 font-bold hover:bg-secondary transition-colors">
                See insights
              </button>
              <button onClick={dismiss}
                className="h-12 flex-1 rounded-2xl bg-primary text-primary-foreground font-bold hover:bg-primary/90 transition-all">
                Keep it up
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
