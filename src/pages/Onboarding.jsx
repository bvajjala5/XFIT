import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '@/lib/AuthContext';
import {
  ArrowRight, ArrowLeft, Target, Gauge, Heart, Flame, Dumbbell, Footprints,
  Flower2, Zap, HeartPulse, PersonStanding, Sparkles, Home, TrendingUp, User,
  Clock, Check,
} from 'lucide-react';
import { addItem, loadGoals, saveGoals } from '@/lib/goalsTracker';
import { toast } from 'sonner';

const goals = [
  {id:'lose_weight',label:'Lose Weight',icon:Flame,desc:'Burn fat and get lean'},
  {id:'build_muscle',label:'Build Muscle',icon:Dumbbell,desc:'Gain strength and size'},
  {id:'improve_endurance',label:'Improve Endurance',icon:Footprints,desc:'Run further, last longer'},
  {id:'flexibility',label:'Flexibility',icon:Flower2,desc:'Move better, feel better'},
];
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
const starterGoals = ['Workout 3 times a week', 'Drink 8 glasses of water', 'Walk 10,000 steps'];
const tour = [
  {icon:Home,title:'Home',desc:'Today’s workout, check-in and weekly progress.'},
  {icon:Dumbbell,title:'Workouts',desc:'Pick a session, follow a plan, or build your own.'},
  {icon:Sparkles,title:'Uttar AI',desc:'Ask anything or let AI build a week around your goal.'},
  {icon:TrendingUp,title:'Insights',desc:'Log food and health numbers, then see your trends.'},
  {icon:User,title:'Profile',desc:'Goals, wallpaper, accent, data tools and your account.'},
];

export default function Onboarding({ onComplete }) {
  const { user, updateUserData } = useAuth();
  const [step, setStep] = useState(0);
  const [goal, setGoal] = useState('');
  const [level, setLevel] = useState('');
  const [types, setTypes] = useState([]);
  const [minutes, setMinutes] = useState(30);
  const [existingGoals, setExistingGoals] = useState([]);
  const [selectedGoals, setSelectedGoals] = useState([]);
  const [saving, setSaving] = useState(false);

  // Suppress floating actions while onboarding owns the screen.
  useEffect(() => {
    document.body.dataset.onboarding = 'true';
    return () => { delete document.body.dataset.onboarding; };
  }, []);

  // Only offer goal setup to someone who does not already have goals.
  useEffect(() => {
    let active = true;
    loadGoals(user?.uid).then((items) => {
      if (!active) return;
      setExistingGoals(Array.isArray(items) ? items : []);
    });
    return () => { active = false; };
  }, [user?.uid]);

  const hasGoals = existingGoals.length > 0;
  const stepIds = ['welcome', 'goal', 'level', 'types', 'time', 'tour', ...(hasGoals ? [] : ['goals'])];
  const currentStep = Math.min(step, stepIds.length - 1);
  const current = stepIds[currentStep];

  const toggleType = (id) => setTypes((prev) => prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]);
  const toggleStarterGoal = (text) => setSelectedGoals((prev) => prev.includes(text) ? prev.filter((g) => g !== text) : [...prev, text]);

  const canNext =
    current === 'goal' ? !!goal :
    current === 'level' ? !!level :
    current === 'types' ? types.length > 0 :
    !!minutes;

  const handleFinish = async (skipGoals = false) => {
    setSaving(true);
    try {
      if (!skipGoals && !hasGoals && selectedGoals.length && user?.uid) {
        let next = existingGoals;
        selectedGoals.forEach((text) => { next = addItem(next, text); });
        await saveGoals(user.uid, next);
      }
      await updateUserData({
        fitness_goal: goal,
        experience_level: level,
        preferred_types: types,
        session_minutes: minutes,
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
              Training, nutrition, health and progress in one calm space. A few quick questions and a short tour, then you&rsquo;re in.
            </p>
          </div>
          <p className="text-xs text-muted-foreground">You can change everything later in Profile.</p>
        </div>
      );
    }
    if (current === 'goal') {
      return (
        <div className="space-y-4">
          <div className="mb-8 text-center">
            <Target className="mx-auto mb-3 h-10 w-10 text-accent-ink" />
            <h2 className="text-2xl font-bold">What&rsquo;s your goal?</h2>
            <p className="mt-1 text-sm text-muted-foreground">We&rsquo;ll personalize your experience</p>
          </div>
          <div className="grid grid-cols-1 gap-3">
            {goals.map((g) => (
              <button key={g.id} onClick={() => setGoal(g.id)} className={`glass rounded-2xl p-4 text-left transition-all ${goal === g.id ? 'border-primary bg-primary/10 ring-1 ring-primary' : 'hover:bg-secondary/50'}`}>
                <div className="flex items-center gap-3">
                  <g.icon className="h-6 w-6 text-accent-ink" strokeWidth={1.75} />
                  <div><div className="font-semibold">{g.label}</div><div className="text-xs text-muted-foreground">{g.desc}</div></div>
                </div>
              </button>
            ))}
          </div>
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
              <button key={option.id} onClick={() => setMinutes(option.id)} className={`glass rounded-2xl p-4 text-center transition-all ${minutes === option.id ? 'border-primary bg-primary/10 ring-1 ring-primary' : 'hover:bg-secondary/50'}`}>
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
    return (
      <div className="space-y-4">
        <div className="mb-6 text-center">
          <Target className="mx-auto mb-3 h-10 w-10 text-accent-ink" />
          <h2 className="text-2xl font-bold">Set your first goals</h2>
          <p className="mt-1 text-sm text-muted-foreground">Pick any to start. You can add more from Home.</p>
        </div>
        <div className="space-y-2">
          {starterGoals.map((text) => {
            const selected = selectedGoals.includes(text);
            return (
              <button key={text} type="button" onClick={() => toggleStarterGoal(text)} aria-pressed={selected}
                className={`glass flex w-full items-center gap-3 rounded-2xl p-3 text-left transition-all ${selected ? 'border-primary bg-primary/10 ring-1 ring-primary' : 'hover:bg-secondary/50'}`}>
                <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${selected ? 'border-primary bg-primary text-primary-foreground' : 'border-border'}`}>
                  {selected && <Check className="h-3 w-3" strokeWidth={3} />}
                </span>
                <span className="text-sm font-medium">{text}</span>
              </button>
            );
          })}
        </div>
        <p className="text-center text-xs text-muted-foreground">Not ready? You can do this later.</p>
      </div>
    );
  };

  return (
    <div className="min-h-dvh-screen safe-p-lg bg-background flex items-center justify-center">
      <div className="w-full max-w-md">
        <div className="mb-8 flex items-center justify-center gap-1.5" aria-label={`Step ${currentStep + 1} of ${stepIds.length}`}>
          {stepIds.map((id, i) => (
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
          {current === 'goals' ? (
            <>
              <Button variant="secondary" className="h-12 flex-1 rounded-xl font-semibold" disabled={saving} onClick={() => handleFinish(true)}>
                Maybe later
              </Button>
              <Button className="h-12 flex-1 rounded-xl font-semibold" disabled={saving} onClick={() => handleFinish(false)}>
                {saving ? 'Saving…' : selectedGoals.length ? 'Add goals' : 'Finish'}
                {!saving && <ArrowRight className="ml-2 h-4 w-4" />}
              </Button>
            </>
          ) : (
            <Button className="h-12 flex-1 rounded-xl font-semibold" disabled={!canNext || saving}
              onClick={() => currentStep < stepIds.length - 1 ? setStep((s) => s + 1) : handleFinish(false)}>
              {saving ? 'Saving…' : currentStep < stepIds.length - 1 ? 'Continue' : 'Get Started'}
              {!saving && <ArrowRight className="ml-2 h-4 w-4" />}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
