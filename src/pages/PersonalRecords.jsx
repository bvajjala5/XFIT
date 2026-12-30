import RecordInput from '@/components/workout/RecordInput'
import { formatRecord, recordUnit, recordValue } from '@/lib/recordComparison'
import BackButton from '@/components/shared/BackButton'
import { useState } from "react";
import { db } from "@/lib/firestore";
import { doc, getDoc } from "firebase/firestore/lite";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/AuthContext";
import { Trophy, Plus, ChevronDown, ChevronUp, ArrowLeft } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import GlassCard from "@/components/shared/GlassCard";
import { toast } from "sonner";
import { celebratePR } from "@/lib/celebrations";
import { savePR } from "@/lib/personalRecords";
import { bestRecord, recordMetric } from "@/lib/recordComparison";
import { track } from "@/lib/usageAnalytics";

const EXERCISE_CATEGORIES = {
  "Strength": ["Bench Press","Squat","Deadlift","Overhead Press","Barbell Row","Pull-Up","Dip","Bicep Curl","Tricep Extension","Lateral Raise"],
  "Core": ["Plank","Ab Rollout","Russian Twist","Hanging Leg Raise","Dragon Flag"],
  "Cardio": ["1 Mile Run","5K Run","10K Run","400m Sprint","1 Min Burpees"],
  "Custom": [],
};

export default function PersonalRecords() {
  const { user, userData } = useAuth();
  const [expanded, setExpanded] = useState("Strength");
  const [adding, setAdding] = useState(null);
  const [form, setForm] = useState({ value: "", unit: "lbs", notes: "" });

  const [saving, setSaving] = useState(false);
  const { data: records = {}, refetch, isLoading, isError } = useQuery({
    queryKey: ["personal-records", user?.uid],
    queryFn: async () => {
      const snap = await getDoc(doc(db, "users", user.uid, "personalRecords", "records"));
      return snap.exists() ? snap.data() : {};
    },
    enabled: !!user,
  });

  const handleSave = async (exercise) => {
    if (saving || !user) return;
    const value = recordValue(form.value, form.unit);
    if (!value) {
      toast.error(form.unit === 'min' ? 'Enter minutes or a time like 24:30.' : 'Enter a positive value. Use whole numbers for reps.');
      return;
    }
    setSaving(true);
    try {
      const improved = await savePR(user.uid, exercise, value, form.unit, form.notes);
      if (improved) celebratePR({ exercise, value, unit: form.unit });
      else toast.success("Result saved. Your best is unchanged.");
      track('pr_saved', { source: 'manual' });
      setAdding(null);
      setForm({ value: "", unit: "lbs", notes: "" });
      await refetch();
    } catch {
      toast.error("Could not save your record. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const categories = { ...EXERCISE_CATEGORIES };
  const known = new Set(Object.values(categories).flat());
  categories.Custom = Object.keys(records).filter(ex => !known.has(ex) && Array.isArray(records[ex]));

  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 pb-10 pt-6">
      <div className="relative flex items-center justify-center gap-2 px-12 text-center mb-2">
        <BackButton fallback="/profile" className="icon-button absolute left-0 flex h-11 w-11 shrink-0 items-center justify-center rounded-full"><ArrowLeft className="w-4 h-4" /></BackButton>
        <div className="hidden sm:flex w-10 h-10 rounded-2xl bg-yellow-500/20 items-center justify-center"><Trophy className="w-5 h-5 text-yellow-500" /></div>
        <div><h1 className="text-xl font-black">Personal Records</h1><p className="text-xs text-muted-foreground">Track your best performances</p></div>
      </div>

      {isLoading && <p role="status">Loading records…</p>}
      {isError && <p role="alert">Could not load records. <button className="min-h-[44px] underline" onClick={() => refetch()}>Try again</button></p>}
      {!isLoading && !isError && Object.entries(categories).filter(([, exercises]) => exercises.length).map(([cat, exercises]) => (
        <GlassCard key={cat} className="overflow-hidden p-0">
          <button onClick={() => setExpanded(e => e === cat ? null : cat)}
            className="flex min-h-[48px] w-full items-center justify-between p-4 transition-colors hover:bg-secondary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
            <span className="font-semibold text-sm">{cat}</span>
            {expanded === cat ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
          </button>
          <AnimatePresence>
            {expanded === cat && (
              <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} className="overflow-hidden">
                <div className="px-4 pb-4 space-y-2">
                  {exercises.map(ex => {
                    const best = bestRecord(ex, records[ex]);
                    const isAdding = adding === ex;
                    return (
                      <div key={ex} className="bg-secondary/30 rounded-xl p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-sm font-medium">{ex}</p>
                            {best ? (
                              <p className="text-xs text-yellow-500 font-bold flex items-center gap-1"><Trophy className="w-3 h-3" /> {recordMetric(ex).fastest ? 'Fastest' : 'Best'} · {formatRecord(ex, best, true)}</p>
                            ) : (
                              <p className="text-xs text-muted-foreground">No record yet</p>
                            )}
                          </div>
                          <button disabled={saving} onClick={() => {
                            setForm({ value: "", unit: recordUnit(ex, records[ex]?.[0]?.unit, userData?.weight_unit), notes: "" });
                            setAdding(isAdding ? null : ex);
                          }}
                            aria-label={isAdding ? `Close record form for ${ex}` : `Add a record for ${ex}`}
                            className="icon-button h-10 w-10 border-primary/20 bg-primary/15 text-accent-ink hover:bg-primary/25 hover:text-accent-ink">
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>
                        <AnimatePresence>
                          {isAdding && (
                            <motion.div initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }}
                              className="space-y-2 pt-2 border-t border-border/30">
                              <RecordInput name={ex} value={form.value} unit={form.unit}
                                onValue={value => setForm(f => ({ ...f, value }))}
                                onUnit={unit => setForm(f => ({ ...f, unit, value: '' }))} />
                              <input aria-label="Record notes" placeholder="Notes (optional)" value={form.notes}
                                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                                className="w-full bg-background border border-border/40 rounded-xl px-3 py-2 text-sm outline-none focus:border-primary/50" />
                              <button disabled={saving} onClick={() => handleSave(ex)}
                                className="min-h-[44px] w-full rounded-xl bg-primary text-sm font-bold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90">
                                Save Record
                              </button>
                              {(records[ex] || []).slice(0, 3).map((r, i) => (
                                <div key={i} className="flex justify-between text-xs text-muted-foreground">
                                  <span>{new Date(r.date).toLocaleDateString()}</span>
                                  <span className="font-medium">{formatRecord(ex, r)}</span>
                                </div>
                              ))}
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </GlassCard>
      ))}
    </div>
  );
}