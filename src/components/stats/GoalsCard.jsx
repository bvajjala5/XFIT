import { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/lib/AuthContext';
import GlassCard from '@/components/shared/GlassCard';
import GoalRecommendation from '@/components/stats/GoalRecommendation';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { Dumbbell, Moon, Utensils, Footprints, Target, ChevronDown, ChevronUp, Pencil, Check, X, ArrowUp, ArrowDown } from 'lucide-react';
import {
  PROFILE_GOAL_CATEGORIES,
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

  const saveGoal = async (id, newVal) => {
    // Use the ref so two sequential saves from the recommendation card both
    // build on the latest values instead of a stale render closure.
    const previous = goalDataRef.current;
    const prev = previous[id]?.current;
    const history = [...(previous[id]?.history||[]),{value:prev,updatedAt:new Date().toISOString()}];
    const base = {...previous,[id]:{current:normalizeGoalValue(id, newVal),history}};
    const derived = withDerivedWeeklyMinutes(base);
    const updated = derived === base ? base : {
      ...derived,
      weekly_minutes: {
        ...derived.weekly_minutes,
        history: [...(derived.weekly_minutes?.history || []), {
          value: previous.weekly_minutes?.current,
          updatedAt: new Date().toISOString(),
        }],
      },
    };
    goalDataRef.current = updated;
    setGoalData(updated);
    setEditingGoal(null);

    try {
      await updateUserData({goals:updated});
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

  async function acceptSuggestion(suggestion) {
    setSavingSuggestion(true);
    try {
      await saveGoal('workouts_per_week', suggestion.proposedWorkouts);
      await saveGoal('weekly_minutes', suggestion.proposedMinutes);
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
