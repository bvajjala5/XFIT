import { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/lib/AuthContext';
import GlassCard from '@/components/shared/GlassCard';
import GoalRecommendation from '@/components/stats/GoalRecommendation';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { Dumbbell, Moon, Utensils, Footprints, Target, ChevronDown, ChevronUp, Pencil, Check, X, ArrowUp, ArrowDown } from 'lucide-react';
import {
  PROFILE_GOAL_CATEGORIES,
  clampGoalValue,
  hydrateProfileGoals,
  normalizeGoalValue,
  syncProfileGoalsToLocalStorage,
  withDerivedWeeklyMinutes,
} from '@/lib/profileGoals';

const CATEGORY_ICONS = { workout: Dumbbell, nutrition: Utensils, sleep: Moon, activity: Footprints };

export default function GoalsCard() {
  const { userData, updateUserData } = useAuth();
  const [goalExpanded, setGoalExpanded] = useState({workout:false,nutrition:false,sleep:false,activity:false});
  const [editingGoal, setEditingGoal] = useState(null);
  const [editGoalVal, setEditGoalVal] = useState('');
  const [goalData, setGoalData] = useState({});
  const [savingSuggestion, setSavingSuggestion] = useState(false);
  const editRef = useRef(null);
  const goalDataRef = useRef({});

  useEffect(() => {
    if (editingGoal) editRef.current?.focus();
  }, [editingGoal]);

  // Mirror state into a ref outside render so sequential saves can build on
  // the latest values without a stale render closure.
  useEffect(() => {
    goalDataRef.current = goalData;
  }, [goalData]);

  // Hydrate the editable goals whenever the profile loads (adjust state during
  // render so it lands before paint and without an extra effect pass).
  const [prevUserData, setPrevUserData] = useState(null);
  if (userData !== prevUserData) {
    setPrevUserData(userData);
    if (userData) {
      setGoalData(hydrateProfileGoals(userData.goals));
    }
  }

  // Batch writes keep a suggested goal trio consistent, and only derive weekly
  // minutes when the workout count or session length actually changed.
  const applyUpdates = async (updates, { derive = true } = {}) => {
    const previous = goalDataRef.current;
    const updatedAt = new Date().toISOString();
    const next = { ...previous };
    Object.entries(updates).forEach(([id, newVal]) => {
      next[id] = {
        current: normalizeGoalValue(id, newVal),
        history: [...(next[id]?.history || []), { value: next[id]?.current, updatedAt }],
      };
    });

    const shouldDerive = derive
      && (updates.workouts_per_week !== undefined || updates.mins_per_session !== undefined);
    const derived = shouldDerive ? withDerivedWeeklyMinutes(next) : next;
    const updated = derived === next ? next : {
      ...derived,
      weekly_minutes: {
        ...derived.weekly_minutes,
        history: [...(derived.weekly_minutes?.history || []), {
          value: previous.weekly_minutes?.current,
          updatedAt,
        }],
      },
    };
    goalDataRef.current = updated;
    setGoalData(updated);
    setEditingGoal(null);

    try {
      await updateUserData({ goals: updated });
    } catch (error) {
      console.error('Could not save goal:', error);
      toast.error('Could not save goal');
      goalDataRef.current = previous;
      setGoalData(previous);
      return;
    }

    // Sync to localStorage so WaterTracker, MealTracker, HealthHub pick up changes.
    syncProfileGoalsToLocalStorage(
      updated,
      typeof window !== 'undefined' ? window.localStorage : null,
      typeof window !== 'undefined' ? () => window.dispatchEvent(new Event('storage')) : null,
    );
  };

  const saveGoal = (id, newVal) => applyUpdates({ [id]: newVal });

  async function acceptSuggestion(suggestion) {
    setSavingSuggestion(true);
    try {
      const workouts = clampGoalValue('workouts_per_week', suggestion.proposedWorkouts);
      const minutes = clampGoalValue('weekly_minutes', suggestion.proposedMinutes);
      const sessionMinutes = clampGoalValue(
        'mins_per_session',
        Math.round((minutes / Math.max(1, workouts)) * 10) / 10,
      );
      await applyUpdates({
        workouts_per_week: workouts,
        mins_per_session: sessionMinutes,
        weekly_minutes: minutes,
      }, { derive: false });
    } finally {
      setSavingSuggestion(false);
    }
  }

  function editSuggestion(suggestion) {
    setGoalExpanded((prev) => ({...prev, workout:true}));
    setEditingGoal('workouts_per_week');
    setEditGoalVal(String(suggestion.proposedWorkouts));
  }

  function getTrend(current, prev) {
    if (prev==null) return null;
    const c=parseFloat(current), p=parseFloat(prev);
    if (c>p) return 'up'; if (c<p) return 'down'; return 'same';
  }

  return (
      <GlassCard id="my-goals" className="space-y-3 scroll-mt-24">
        <h2 className="font-semibold text-sm flex items-center gap-2"><Target className="w-4 h-4" /> My Goals</h2>
        <GoalRecommendation
          goals={goalData}
          onAccept={acceptSuggestion}
          onEdit={editSuggestion}
          saving={savingSuggestion}
        />
        {PROFILE_GOAL_CATEGORIES.map(cat=>{
          const Icon = CATEGORY_ICONS[cat.key];
          return (
          <div key={cat.key}>
            <button className="w-full flex items-center justify-between py-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors" onClick={()=>setGoalExpanded(e=>({...e,[cat.key]:!e[cat.key]}))}>
              <span className="flex items-center gap-2"><Icon className="w-4 h-4" />{cat.label}</span>{goalExpanded[cat.key]?<ChevronUp className="w-4 h-4"/>:<ChevronDown className="w-4 h-4"/>}
            </button>
            {goalExpanded[cat.key] && (
              <div className="space-y-2 pb-2">
                {cat.goals.map(g=>{
                  const gd=goalData[g.id]||{current:g.default,history:[]};
                  const prev=gd.history?.slice(-1)[0]?.value;
                  const trend=getTrend(gd.current,prev);
                  const isEdit=editingGoal===g.id;
                  return (
                    <div key={g.id} className="flex items-center justify-between gap-2 bg-secondary/30 rounded-xl px-3 py-2">
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-medium truncate">{g.label}</div>
                        {prev!=null&&<div className="text-[10px] text-muted-foreground">Previously: {prev} {g.unit}</div>}
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        {trend==='up'&&<ArrowUp className="w-3.5 h-3.5 text-green-400"/>}
                        {trend==='down'&&<ArrowDown className="w-3.5 h-3.5 text-red-400"/>}
                        {isEdit ? (
                          <div className="flex items-center gap-1">
                            <Input ref={editRef} value={editGoalVal} onChange={e=>setEditGoalVal(e.target.value)} className="w-20 h-7 text-xs bg-background border-border rounded-lg px-2"/>
                            <button onClick={()=>saveGoal(g.id,editGoalVal)} className="text-green-400 p-1"><Check className="w-3 h-3"/></button>
                            <button onClick={()=>setEditingGoal(null)} className="text-muted-foreground p-1"><X className="w-3 h-3"/></button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-accent-ink">{gd.current} <span className="text-[10px] text-muted-foreground font-normal">{g.unit}</span></span>
                            <button onClick={()=>{setEditingGoal(g.id);setEditGoalVal(String(gd.current));}} className="text-muted-foreground hover:text-foreground p-1"><Pencil className="w-3 h-3"/></button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          );
        })}
      </GlassCard>
  );
}
