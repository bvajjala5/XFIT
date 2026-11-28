import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '@/lib/AuthContext';
import {
  ArrowRight, ArrowLeft, Target, Gauge, Heart, Dumbbell,
  Flower2, Zap, HeartPulse, PersonStanding, Sparkles, Home, TrendingUp, User,
  Clock,
} from 'lucide-react';
import {
  PROFILE_GOAL_CATEGORIES,
  hydrateProfileGoals,
  isValidGoalValue,
  normalizeGoalValue,
  syncProfileGoalsToLocalStorage,
} from '@/lib/profileGoals';
import { toast } from 'sonner';

const levels = [
  {id:'beginner',label:'Beginner',desc:'New to working out'},
  {id:'intermediate',label:'Intermediate',desc:'6+ months experience'},
  {id:'advanced',label:'Advanced',desc:'2+ years experience'},
];
const workoutTypes = [
  {id:'hiit',label:'HIIT',icon:Zap},
  {id:'yoga',label:'Yoga',icon:Flower2},
  {id:'strength',label:'Strength',icon:Dumbbell},
  {id:'cardio',label:'Cardio',icon:HeartPulse},
  {id:'mobility',label:'Mobility',icon:PersonStanding},
];
const timeOptions = [
  {id:15,label:'15 min',desc:'Quick sessions'},
  {id:30,label:'30 min',desc:'Most days'},
  {id:45,label:'45 min',desc:'Room to go deeper'},
  {id:60,label:'60 min',desc:'Long, full sessions'},
];
const tour = [
  {icon:Home,title:'Home',desc:'Today’s workout, check-in and weekly progress.'},
  {icon:Dumbbell,title:'Workouts',desc:'Pick a session, follow a plan, or build your own.'},
  {icon:Sparkles,title:'Uttar AI',desc:'Ask anything or let AI build a week around your goal.'},
  {icon:TrendingUp,title:'Insights',desc:'Log food and health numbers, set My Goals, then see your trends.'},
  {icon:User,title:'Profile',desc:'Wallpaper, accent, data tools and your account.'},
];

const GOAL_STEP_IDS = PROFILE_GOAL_CATEGORIES.map((category) => `goals-${category.key}`);
const STEP_IDS = ['welcome', ...GOAL_STEP_IDS, 'level', 'types', 'time', 'tour'];
const TIME_GOAL_IDS = new Set(['bedtime', 'wake_time']);

function withDerivedWeeklyMinutes(data) {
  const workouts = Number(data.workouts_per_week?.current);
  const minutes = Number(data.mins_per_session?.current);
  if (!Number.isFinite(workouts) || !Number.isFinite(minutes) || workouts <= 0 || minutes <= 0) return data;
  return {
    ...data,
    weekly_minutes: { ...data.weekly_minutes, current: workouts * minutes },
  };
}

export default function Onboarding({ onComplete }) {
  const { userData, updateUserData } = useAuth();
  const [step, setStep] = useState(0);
  const [level, setLevel] = useState('');
  const [types, setTypes] = useState([]);
  const [minutes, setMinutes] = useState(30);
  const [goalData, setGoalData] = useState(() => hydrateProfileGoals(userData?.goals));
  const [saving, setSaving] = useState(false);

  // Suppress floating actions while onboarding owns the screen.
  useEffect(() => {
    document.body.dataset.onboarding = 'true';
    return () => { delete document.body.dataset.onboarding; };
  }, []);

  const currentStep = Math.min(step, STEP_IDS.length - 1);
  const current = STEP_IDS[currentStep];
  const goalCategory = PROFILE_GOAL_CATEGORIES.find((category) => current === `goals-${category.key}`);

  const toggleType = (id) => setTypes((prev) => prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]);

  const updateGoal = (id, value, deriveWeeklyMinutes = false) => {
    setGoalData((prev) => {
      const next = { ...prev, [id]: { ...prev[id], current: value } };
      return deriveWeeklyMinutes ? withDerivedWeeklyMinutes(next) : next;
    });
  };

  const chooseMinutes = (value) => {
    setMinutes(value);
    updateGoal('mins_per_session', value, true);
  };

  const canNext =
    goalCategory ? goalCategory.goals.every((goal) => isValidGoalValue(goal.id, goalData[goal.id]?.current)) :
    current === 'level' ? !!level :
    current === 'types' ? types.length > 0 :
    !!minutes;

  const handleFinish = async () => {
    setSaving(true);
    try {
      const goals = Object.fromEntries(
        Object.entries(goalData).map(([id, entry]) => [
          id,
          { current: normalizeGoalValue(id, entry.current), history: Array.isArray(entry.history) ? entry.history : [] },
        ]),
      );
      if (typeof window !== 'undefined') {
        syncProfileGoalsToLocalStorage(
          goals,
          window.localStorage,
          () => window.dispatchEvent(new Event('storage')),
        );
      }
      await updateUserData({
        experience_level: level,
        preferred_types: types,
        session_minutes: minutes,
        goals,
        onboarding_complete: true,
      });
      onComplete();
    } catch {
      toast.error('Could not save your setup. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const stepContent = () => {
    if (current === 'welcome') {
      return (
        <div className="space-y-4 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-accent-ink">
            <Sparkles className="h-7 w-7" aria-hidden="true" />
          </span>
          <div className="space-y-2">
            <h2 className="text-2xl font-bold">Welcome to Uttar Fitness</h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Training, nutrition, health and progress in one calm space. Set your goals, answer a few quick questions, then you&rsquo;re in.
            </p>
          </div>
          <p className="text-xs text-muted-foreground">You can change everything later in Profile or Insights.</p>
        </div>
      );
    }

    if (goalCategory) {
      return (
        <div className="space-y-4">
          <div className="mb-6 text-center">
            <Target className="mx-auto mb-3 h-10 w-10 text-accent-ink" />
            <h2 className="text-2xl font-bold">{goalCategory.label}</h2>
            <p className="mt-1 text-sm text-muted-foreground">Saved to Insights → My Goals</p>
          </div>
          <div className="space-y-2">
            {goalCategory.goals.map((goal) => {
              const value = goalData[goal.id]?.current ?? '';
              const isTime = TIME_GOAL_IDS.has(goal.id);
              const valid = isValidGoalValue(goal.id, value);
              return (
                <label key={goal.id} htmlFor={`onboarding-goal-${goal.id}`} className="glass flex items-center justify-between gap-3 rounded-2xl p-3 text-left">
                  <span className="min-w-0 text-sm font-medium">{goal.label}</span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <Input
                      id={`onboarding-goal-${goal.id}`}
                      type={isTime ? 'text' : 'number'}
                      inputMode={isTime ? undefined : 'decimal'}
                      value={value}
                      onChange={(event) => updateGoal(
                        goal.id,
                        event.target.value,
                        goal.id === 'workouts_per_week' || goal.id === 'mins_per_session',
                      )}
                      aria-invalid={!valid}
                      className="h-10 w-24 rounded-xl bg-secondary/50 px-2 text-center text-sm font-bold"
                    />
                    <span className="text-[11px] font-medium text-muted-foreground">{goal.unit}</span>
                  </span>
                </label>
              );
            })}
          </div>
          {goalCategory.key === 'workout' && (
            <p className="text-center text-xs text-muted-foreground">Weekly minutes update from your days and session length.</p>
          )}
        </div>
      );
    }

    if (current === 'level') {
      return (
        <div className="space-y-4">
          <div className="mb-8 text-center">
            <Gauge className="mx-auto mb-3 h-10 w-10 text-accent-ink" />
            <h2 className="text-2xl font-bold">Experience level?</h2>
            <p className="mt-1 text-sm text-muted-foreground">We&rsquo;ll match your intensity</p>
          </div>
          <div className="grid grid-cols-1 gap-3">
            {levels.map((l) => (
              <button key={l.id} onClick={() => setLevel(l.id)} className={`glass rounded-2xl p-4 text-left transition-all ${level === l.id ? 'border-primary bg-primary/10 ring-1 ring-primary' : 'hover:bg-secondary/50'}`}>
                <div className="font-semibold">{l.label}</div>
                <div className="text-xs text-muted-foreground">{l.desc}</div>
              </button>
            ))}
          </div>
        </div>
      );
    }

    if (current === 'types') {
      return (
        <div className="space-y-4">
          <div className="mb-8 text-center">
            <Heart className="mx-auto mb-3 h-10 w-10 text-accent-ink" />
            <h2 className="text-2xl font-bold">What do you enjoy?</h2>
            <p className="mt-1 text-sm text-muted-foreground">Select all that apply</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {workoutTypes.map((t) => (
              <button key={t.id} onClick={() => toggleType(t.id)} className={`glass rounded-2xl p-4 text-center transition-all ${types.includes(t.id) ? 'border-primary bg-primary/10 ring-1 ring-primary' : 'hover:bg-secondary/50'}`}>
                <t.icon className="mx-auto mb-1 h-6 w-6 text-accent-ink" strokeWidth={1.75} />
                <div className="text-sm font-semibold">{t.label}</div>
              </button>
            ))}
          </div>
        </div>
      );
    }

    if (current === 'time') {
      return (
        <div className="space-y-4">
          <div className="mb-8 text-center">
            <Clock className="mx-auto mb-3 h-10 w-10 text-accent-ink" />
            <h2 className="text-2xl font-bold">How long can you train?</h2>
            <p className="mt-1 text-sm text-muted-foreground">We&rsquo;ll size your sessions to fit</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {timeOptions.map((option) => (
              <button key={option.id} onClick={() => chooseMinutes(option.id)} className={`glass rounded-2xl p-4 text-center transition-all ${minutes === option.id ? 'border-primary bg-primary/10 ring-1 ring-primary' : 'hover:bg-secondary/50'}`}>
                <div className="text-base font-bold text-accent-ink">{option.label}</div>
                <div className="text-xs text-muted-foreground">{option.desc}</div>
              </button>
            ))}
          </div>
        </div>
      );
    }

    if (current === 'tour') {
      return (
        <div className="space-y-4">
          <div className="mb-6 text-center">
            <Home className="mx-auto mb-3 h-10 w-10 text-accent-ink" />
            <h2 className="text-2xl font-bold">A quick look around</h2>
            <p className="mt-1 text-sm text-muted-foreground">Five places you&rsquo;ll come back to</p>
          </div>
          <div className="space-y-2">
            {tour.map(({ icon: Icon, title, desc }) => (
              <div key={title} className="glass flex items-start gap-3 rounded-2xl p-3 text-left">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-accent-ink">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{title}</p>
                  <p className="text-xs leading-snug text-muted-foreground">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      );
    }

    return null;
  };

  return (
    <div className="min-h-dvh-screen safe-p-lg bg-background flex items-center justify-center">
      <div className="w-full max-w-md">
        <div className="mb-8 flex items-center justify-center gap-1.5" aria-label={`Step ${currentStep + 1} of ${STEP_IDS.length}`}>
          {STEP_IDS.map((id, i) => (
            <div key={id} className={`h-1.5 rounded-full transition-all duration-300 ${i === currentStep ? 'w-8 bg-primary' : i < currentStep ? 'w-4 bg-primary/50' : 'w-4 bg-secondary'}`} />
          ))}
        </div>
        <AnimatePresence mode="wait">
          <motion.div key={current} initial={{opacity:0,x:30}} animate={{opacity:1,x:0}} exit={{opacity:0,x:-30}} transition={{duration:0.2}}>
            {stepContent()}
          </motion.div>
        </AnimatePresence>
        <div className="mt-8 flex gap-3">
          {currentStep > 0 && (
            <Button variant="secondary" onClick={() => setStep((s) => Math.max(0, s - 1))} className="rounded-xl" aria-label="Back">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          )}
          <Button className="h-12 flex-1 rounded-xl font-semibold" disabled={!canNext || saving}
            onClick={() => currentStep < STEP_IDS.length - 1 ? setStep((s) => s + 1) : handleFinish()}>
            {saving ? 'Saving…' : currentStep < STEP_IDS.length - 1 ? 'Continue' : 'Get Started'}
            {!saving && <ArrowRight className="ml-2 h-4 w-4" />}
          </Button>
        </div>
      </div>
    </div>
  );
}
