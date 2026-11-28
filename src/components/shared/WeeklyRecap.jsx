import { useCallback, useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import { X, Flame, Clock, Dumbbell } from "lucide-react";
import useFocusTrap from '@/hooks/useFocusTrap';

export default function WeeklyRecap({ logs = [], open, onDismiss }) {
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

  // Uncontrolled mode: self-manage (Sundays only, once per week)
  useEffect(() => {
    if (controlled) return undefined;
    const today = new Date();
    if (today.getDay() !== 0) return undefined;
    const lastShown = localStorage.getItem("xfit_recap_shown");
    const thisWeek = `${today.getFullYear()}-W${Math.ceil(today.getDate()/7)}`;
    if (lastShown === thisWeek) return undefined;
    localStorage.setItem("xfit_recap_shown", thisWeek);
    const t = setTimeout(() => setShow(true), 2000);
    return () => clearTimeout(t);
  }, [controlled]);

  const [now] = useState(() => Date.now());
  const weekLogs = logs.filter(l => {
    const d = l.completedAt?.toDate?.();
    if (!d) return false;
    const diff = (now - d.getTime()) / (1000 * 60 * 60 * 24);
    return diff <= 7;
  });

  const totalMins = Math.round(weekLogs.reduce((s, l) => s + (l.duration_seconds || 0), 0) / 60);
  const totalCals = weekLogs.reduce((s, l) => s + (l.calories_burned || 0), 0);
  useFocusTrap(contentRef, show && weekLogs.length > 0, dismiss);

  if (!show || weekLogs.length === 0) return null;

  return createPortal(
    <AnimatePresence>
      {show && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          className="safe-p fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto overscroll-contain bg-black/70 backdrop-blur-sm"
          onClick={dismiss}>
          <motion.div ref={contentRef} initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }}
            className="relative my-auto max-h-full w-full max-w-sm space-y-5 overflow-y-auto overscroll-contain rounded-3xl border border-border/50 bg-card p-5 text-center shadow-2xl focus:outline-none sm:p-7"
            role="dialog" aria-modal="true" aria-labelledby="weekly-recap-title"
            tabIndex={-1}
            onClick={event => event.stopPropagation()}>
            <button onClick={dismiss} aria-label="Close" className="absolute top-4 right-4 text-muted-foreground hover:text-foreground"><X className="w-5 h-5" /></button>
            <div className="space-y-1">
              <p className="text-xs font-bold text-accent-ink uppercase tracking-wider">Weekly recap</p>
              <h2 id="weekly-recap-title" className="text-2xl font-black">Great week!</h2>
              <p className="text-muted-foreground text-sm">Here is what you accomplished this week</p>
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
            <button onClick={() => { setShow(false); onDismiss?.(); }}
              className="w-full h-12 rounded-2xl bg-primary text-primary-foreground font-bold hover:bg-primary/90 transition-all">
              Keep it up
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}