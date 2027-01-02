import { useCalorieProfile } from '@/hooks/useCalorieProfile';
import { useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '@/lib/AuthContext';
import {
  ArrowRight, ArrowLeft, Target, Gauge, Heart, Dumbbell,
  Flower2, Zap, HeartPulse, PersonStanding, Sparkles, Home, TrendingUp, User,
  Clock, CalendarDays, LayoutGrid, ArrowDownUp, Cable, Weight, Box, CircleDot, RectangleHorizontal,
  Ruler, Scale, Cake,
} from 'lucide-react';
import {
  onboardingGoals,
  hydrateProfileGoals,
  withDerivedWeeklyMinutes,
} from '@/lib/profileGoals';
import { toast } from 'sonner';
import { HEALTH_CONNECT_PROMPT } from '@/lib/healthConnect';
import { EQUIPMENT_OPTIONS, normalizeEquipmentIds } from '@/lib/equipment';
import { accountStorage, weightUnit } from '@/lib/accountStorage';
import { db } from '@/lib/firestore';
import { doc, setDoc } from 'firebase/firestore/lite';
import { localDateStr } from '@/lib/utils';
import { ageFromBirthday, heightCmFromInput, heightInputFromCm, normalizeBirthday } from '@/lib/profileBio';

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

const EQUIPMENT_ICONS = {
  none: PersonStanding,
  dumbbells: Dumbbell,
  barbell: Weight,
  bench: RectangleHorizontal,
  pull_up_bar: TrendingUp,
  dip_bars: ArrowDownUp,
  cable_pulley: Cable,
  leverage_machine: LayoutGrid,
  smith_machine: LayoutGrid,
  kettlebell: Weight,
  band: Zap,
  stability_ball: CircleDot,
  sled_machine: Box,
};
const equipmentOptions = EQUIPMENT_OPTIONS.map((option) => ({
  ...option,
  icon: EQUIPMENT_ICONS[option.id] || Zap,
}));
const timeOptions = [
  {id:15,label:'15 min',desc:'Quick sessions'},
  {id:30,label:'30 min',desc:'Most days'},
  {id:45,label:'45 min',desc:'Room to go deeper'},
  {id:60,label:'60 min',desc:'Long, full sessions'},
];
const dayOptions = [2, 3, 4, 5];
const focusGoals = [
  { id:'build', label:'Build muscle', desc:'Strength and size', icon:Dumbbell, fitnessGoal:'build_muscle', defaults:{ workouts_per_week:4, daily_calories:2500, daily_protein:160 } },
  { id:'lose', label:'Lose weight', desc:'Fat loss and conditioning', icon:Target, fitnessGoal:'lose_weight', defaults:{ workouts_per_week:4, daily_calories:1900, daily_protein:140 } },
  { id:'fitness', label:'Get fitter', desc:'Endurance and energy', icon:HeartPulse, fitnessGoal:'improve_endurance', defaults:{ workouts_per_week:4, weekly_minutes:180 } },
  { id:'mobility', label:'Move better', desc:'Mobility and flexibility', icon:Flower2, fitnessGoal:'flexibility', defaults:{ workouts_per_week:3, weekly_minutes:120 } },
];
const tour = [
  {icon:Home,title:'Home',desc:'Today’s workout, check-in and weekly progress.'},
  {icon:Dumbbell,title:'Workouts',desc:'Pick a session, follow a plan, or build your own.'},
  {icon:Sparkles,title:'Uttar AI',desc:'Ask anything or let AI build a week around your goal.'},
  {icon:TrendingUp,title:'Insights',desc:'Log food and health numbers, set My Goals, then see your trends.'},
  {icon:User,title:'Profile',desc:'Theme, accent, data tools and your account.'},
];

const STEP_IDS = ['welcome', 'about', 'focus', 'level', 'days', 'time', 'types', 'equipment', 'review', 'tour'];

export default function Onboarding({ onComplete }) {
  const { userData, user, updateUserData } = useAuth();
  const calorieProfile = useCalorieProfile(userData);
  const [step, setStep] = useState(0);
  const [focusGoal, setFocusGoal] = useState('');
  const [level, setLevel] = useState(() => userData?.experience_level || '');
  const [daysPerWeek, setDaysPerWeek] = useState(() => userData?.training_days || 3);
  const [types, setTypes] = useState(() => Array.isArray(userData?.preferred_types) ? userData.preferred_types : []);
  const [equipment, setEquipment] = useState(() => normalizeEquipmentIds(Array.isArray(userData?.equipment_access) ? userData.equipment_access : []));
  const [minutes, setMinutes] = useState(() => userData?.session_minutes || 30);
  const [sex, setSex] = useState(() => userData?.sex || '');
  const [birthday, setBirthday] = useState(() => normalizeBirthday(userData?.birthday || ''));
  const [heightUnit, setHeightUnit] = useState(() => (userData?.height_unit === 'in' ? 'in' : 'cm'));
  const [heightValue, setHeightValue] = useState(() => heightInputFromCm(userData?.height_cm, userData?.height_unit === 'in' ? 'in' : 'cm'));
  const initialWeightUnit = weightUnit(user?.uid, userData?.weight_unit);
  const [weightUnitChoice, setWeightUnitChoice] = useState(() => initialWeightUnit);
  const [weightValue, setWeightValue] = useState(() => {
    const w = Number(userData?.weight_kg);
    if (!Number.isFinite(w) || w <= 0) return '';
    return String(Math.round((initialWeightUnit === 'lbs' ? w * 2.2046226218 : w) * 10) / 10);
  });
  const [goalData, setGoalData] = useState(() => hydrateProfileGoals(userData?.goals));
  // Goals this run actually changed. Untouched defaults are not written back:
  // otherwise re-running setup silently resets a saved goal (for example
  // active calories 600 → the 500 default) that lives only on this device.
  const touchedGoals = useRef(new Set());
  const [saving, setSaving] = useState(false);

  // Suppress floating actions while onboarding owns the screen.
  useEffect(() => {
    document.body.dataset.onboarding = 'true';
    return () => { delete document.body.dataset.onboarding; };
  }, []);

  const currentStep = Math.min(step, STEP_IDS.length - 1);
  const current = STEP_IDS[currentStep];

  const chooseFocusGoal = (card) => {
    setFocusGoal(card.id);
    setGoalData((prev) => {
      const next = { ...prev };
      Object.entries(card.defaults).forEach(([id, value]) => {
        next[id] = { ...next[id], current: value };
        touchedGoals.current.add(id);
      });
      return withDerivedWeeklyMinutes(next);
    });
  };

  const chooseDays = (value) => {
    setDaysPerWeek(value);
    touchedGoals.current.add('workouts_per_week');
    touchedGoals.current.add('weekly_minutes');
    setGoalData((prev) => withDerivedWeeklyMinutes({
      ...prev,
      workouts_per_week: { ...prev.workouts_per_week, current: value },
    }));
  };

  const toggleType = (id) => setTypes((prev) => prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]);
  const toggleEquipment = (id) => setEquipment((prev) => {
    const has = prev.includes(id);
    if (id === 'none') return has ? [] : ['none'];
    const next = has ? prev.filter((t) => t !== id) : [...prev.filter((t) => t !== 'none'), id];
    return next;
  });

  const updateGoal = (id, value, deriveWeeklyMinutes = false) => {
    touchedGoals.current.add(id);
    if (deriveWeeklyMinutes) touchedGoals.current.add('weekly_minutes');
    if (id === 'mins_per_session') {
      const numeric = Number(value);
      if (Number.isFinite(numeric)) setMinutes(numeric);
    }
    setGoalData((prev) => {
      const next = { ...prev, [id]: { ...prev[id], current: value } };
      return deriveWeeklyMinutes ? withDerivedWeeklyMinutes(next) : next;
    });
  };

  const chooseMinutes = (value) => {
    setMinutes(value);
    updateGoal('mins_per_session', value, true);
  };

  const birthdayAge = ageFromBirthday(birthday);
  const canNext =
    current === 'focus' ? !!focusGoal :
    current === 'level' ? !!level :
    current === 'types' ? types.length > 0 :
    current === 'equipment' ? equipment.length > 0 :
    current === 'about' ? (!!sex && !!birthday && birthdayAge != null && birthdayAge >= 13) :
    current === 'welcome' || current === 'review' || current === 'tour' ? true :
    !!daysPerWeek && !!minutes;

  const handleFinish = async () => {
    setSaving(true);
    try {
      // The preselected days and minutes are valid choices even without a tap.
      const schedule = withDerivedWeeklyMinutes({
        ...goalData,
        workouts_per_week: { ...goalData.workouts_per_week, current: daysPerWeek },
        mins_per_session: { ...goalData.mins_per_session, current: minutes },
      });
      const fitnessGoal = focusGoals.find((goal) => goal.id === focusGoal)?.fitnessGoal || userData?.fitness_goal || '';
      const goals = onboardingGoals(schedule, { ...calorieProfile, fitness_goal: fitnessGoal }, touchedGoals.current);
      const heightCm = heightCmFromInput(heightValue, heightUnit);
      const rawWeight = Number(weightValue);
      const weightKg = Number.isFinite(rawWeight) && rawWeight > 0
        ? (weightUnitChoice === 'kg' ? rawWeight : rawWeight / 2.2046226218)
        : null;
      const normalizedWeight = weightKg && weightKg >= 30 && weightKg <= 250 ? Math.round(weightKg * 10) / 10 : null;
      // "Set up later" must not erase choices the person already saved. Only
      // replace a field when this run actually picked a value.
      await updateUserData({
        fitness_goal: fitnessGoal,
        experience_level: level || userData?.experience_level || '',
        preferred_types: types.length > 0 ? types : (Array.isArray(userData?.preferred_types) ? userData.preferred_types : []),
        equipment_access: equipment.length > 0 ? equipment : (Array.isArray(userData?.equipment_access) ? userData.equipment_access : []),
        session_minutes: minutes || userData?.session_minutes || 30,
        training_days: daysPerWeek || userData?.training_days || 3,
        sex: sex || userData?.sex || '',
        birthday: normalizeBirthday(birthday) || userData?.birthday || '',
        height_cm: heightCm ?? userData?.height_cm ?? null,
        height_unit: heightUnit,
        weight_kg: normalizedWeight ?? userData?.weight_kg ?? null,
        weight_unit: weightUnitChoice,
        goals,
        onboarding_complete: true,
      });

      // Persist weight unit preference locally so Insights/weight UI matches.
      accountStorage(user?.uid).setItem('xfit_weight_unit', weightUnitChoice);

      // Save the onboarding weight as the first weight check-in when provided.
      if (normalizedWeight && user?.uid) {
        const date = localDateStr();
        const value = weightUnitChoice === 'kg'
          ? normalizedWeight
          : Math.round(normalizedWeight * 2.2046226218 * 10) / 10;
        try {
          await setDoc(doc(db, 'users', user.uid, 'weightLogs', `onboarding_${date}`), {
            value,
            unit: weightUnitChoice,
            date,
            source: 'onboarding',
          }, { merge: true });
        } catch {
          // Non-blocking: profile weight was already saved.
        }
      }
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
          <div className="glass rounded-2xl p-4 text-left">
            <p className="text-xs font-semibold text-accent-ink">Health data</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{HEALTH_CONNECT_PROMPT}</p>
          </div>
        </div>
      );
    }

    if (current === 'about') {
      const maxDob = localDateStr();
      return (
        <div className="space-y-4">
          <div className="mb-6 text-center">
            <User className="mx-auto mb-3 h-10 w-10 text-accent-ink" />
            <h2 className="text-2xl font-bold">About you</h2>
            <p className="mt-1 text-sm text-muted-foreground">This helps personalize calories and training targets.</p>
          </div>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">Sex</p>
              <div className="grid grid-cols-3 gap-2" role="group" aria-label="Sex">
                {[{id:'female',label:'Female'},{id:'male',label:'Male'},{id:'prefer_not_to_say',label:'Prefer not to say'}].map((opt) => (
                  <button key={opt.id} type="button" onClick={() => setSex(opt.id)}
                    className={`glass rounded-xl px-2 py-3 text-xs font-semibold transition-all ${sex === opt.id ? 'border-primary bg-primary/10 ring-1 ring-primary' : 'hover:bg-secondary/50'}`}>
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="onboarding-birthday" className="text-xs font-medium text-muted-foreground flex items-center gap-1.5"><Cake className="h-3.5 w-3.5" /> Birthday</label>
              <Input id="onboarding-birthday" type="date" max={maxDob} value={birthday} onChange={(e) => setBirthday(e.target.value)}
                className="h-12 rounded-xl bg-secondary/40 border-0" />
              <p className="text-[11px] text-muted-foreground">We use this for age-appropriate calorie estimates and a birthday greeting.</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="onboarding-height" className="text-xs font-medium text-muted-foreground flex items-center gap-1.5"><Ruler className="h-3.5 w-3.5" /> Height</label>
                <div className="flex gap-1">
                  <Input id="onboarding-height" type="number" min="0" inputMode="decimal" value={heightValue}
                    onChange={(e) => setHeightValue(e.target.value)} placeholder={heightUnit === 'cm' ? '170' : '67'}
                    className="h-12 rounded-xl bg-secondary/40 border-0" />
                  <button type="button" onClick={() => {
                    const next = heightUnit === 'cm' ? 'in' : 'cm';
                    const cm = heightCmFromInput(heightValue, heightUnit);
                    setHeightUnit(next);
                    setHeightValue(cm ? heightInputFromCm(cm, next) : heightValue);
                  }} className="soft-button h-12 min-w-[44px] px-3 text-xs text-muted-foreground">{heightUnit}</button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="onboarding-weight" className="text-xs font-medium text-muted-foreground flex items-center gap-1.5"><Scale className="h-3.5 w-3.5" /> Weight</label>
                <div className="flex gap-1">
                  <Input id="onboarding-weight" type="number" min="0" inputMode="decimal" value={weightValue}
                    onChange={(e) => setWeightValue(e.target.value)} placeholder={weightUnitChoice === 'kg' ? '70' : '154'}
                    className="h-12 rounded-xl bg-secondary/40 border-0" />
                  <button type="button" onClick={() => {
                    const next = weightUnitChoice === 'kg' ? 'lbs' : 'kg';
                    const raw = Number(weightValue);
                    if (Number.isFinite(raw) && raw > 0) {
                      const kg = weightUnitChoice === 'kg' ? raw : raw / 2.2046226218;
                      const converted = next === 'kg' ? kg : kg * 2.2046226218;
                      setWeightValue(String(Math.round(converted * 10) / 10));
                    }
                    setWeightUnitChoice(next);
                  }} className="soft-button h-12 min-w-[44px] px-3 text-xs text-muted-foreground">{weightUnitChoice}</button>
                </div>
              </div>
            </div>
            <p className="text-[11px] leading-relaxed text-muted-foreground">Your weight is saved as your first weight check-in and can be updated anytime in Insights.</p>
          </div>
        </div>
      );
    }

    if (current === 'focus') {
      return (
        <div className="space-y-4">
          <div className="mb-6 text-center">
            <Target className="mx-auto mb-3 h-10 w-10 text-accent-ink" />
            <h2 className="text-2xl font-bold">What brings you here?</h2>
            <p className="mt-1 text-sm text-muted-foreground">Pick one — you can fine-tune numbers later.</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {focusGoals.map(({ id, label, desc, icon: Icon }) => (
              <button key={id} onClick={() => chooseFocusGoal(focusGoals.find((g) => g.id === id))}
                className={`glass rounded-2xl p-4 text-center transition-all ${focusGoal === id ? 'border-primary bg-primary/10 ring-1 ring-primary' : 'hover:bg-secondary/50'}`}>
                <Icon className="mx-auto mb-2 h-6 w-6 text-accent-ink" strokeWidth={1.75} />
                <div className="text-sm font-semibold">{label}</div>
                <div className="text-[11px] text-muted-foreground">{desc}</div>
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

    if (current === 'days') {
      return (
        <div className="space-y-4">
          <div className="mb-8 text-center">
            <CalendarDays className="mx-auto mb-3 h-10 w-10 text-accent-ink" />
            <h2 className="text-2xl font-bold">How many days?</h2>
            <p className="mt-1 text-sm text-muted-foreground">Choose your weekly workout goal.</p>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {dayOptions.map((value) => (
              <button key={value} onClick={() => chooseDays(value)}
                className={`glass rounded-2xl p-4 text-center transition-all ${daysPerWeek === value ? 'border-primary bg-primary/10 ring-1 ring-primary' : 'hover:bg-secondary/50'}`}>
                <div className="text-lg font-black text-accent-ink">{value}</div>
                <div className="text-[10px] text-muted-foreground">days</div>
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

    if (current === 'equipment') {
      return (
        <div className="space-y-4">
          <div className="mb-8 text-center">
            <Dumbbell className="mx-auto mb-3 h-10 w-10 text-accent-ink" />
            <h2 className="text-2xl font-bold">What equipment do you have?</h2>
            <p className="mt-1 text-sm text-muted-foreground">Uttar AI will use this to personalize workouts</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {equipmentOptions.map((t) => (
              <button key={t.id} onClick={() => toggleEquipment(t.id)} className={`glass rounded-2xl p-4 text-center transition-all ${equipment.includes(t.id) ? 'border-primary bg-primary/10 ring-1 ring-primary' : 'hover:bg-secondary/50'}`}>
                <t.icon className="mx-auto mb-1 h-6 w-6 text-accent-ink" strokeWidth={1.75} />
                <div className="text-sm font-semibold">{t.label}</div>
              </button>
            ))}
          </div>
        </div>
      );
    }

    if (current === 'review') {
      const goalLabel = focusGoals.find((goal) => goal.id === focusGoal)?.label || 'Your goal';
      const heightCm = heightCmFromInput(heightValue, heightUnit);
      const weightDisplay = weightValue ? `${weightValue} ${weightUnitChoice}` : 'Not set';
      const sexLabel = ({female:'Female',male:'Male',prefer_not_to_say:'Prefer not to say'})[sex] || 'Not set';
      return (
        <div className="space-y-4">
          <div className="mb-6 text-center">
            <Sparkles className="mx-auto mb-3 h-10 w-10 text-accent-ink" />
            <h2 className="text-2xl font-bold">Your starting point</h2>
            <p className="mt-1 text-sm text-muted-foreground">Review your choices. Tap Start the tour on the next screen to save.</p>
          </div>
          <div className="glass space-y-3 rounded-2xl p-4 text-sm">
            <p className="flex justify-between gap-3"><span className="text-muted-foreground">Goal</span><span className="font-semibold">{goalLabel}</span></p>
            <p className="flex justify-between gap-3"><span className="text-muted-foreground">Sex</span><span className="font-semibold">{sexLabel}</span></p>
            <p className="flex justify-between gap-3"><span className="text-muted-foreground">Birthday</span><span className="font-semibold">{birthday || 'Not set'}</span></p>
            <p className="flex justify-between gap-3"><span className="text-muted-foreground">Height</span><span className="font-semibold">{heightCm ? `${heightCm} cm` : 'Not set'}</span></p>
            <p className="flex justify-between gap-3"><span className="text-muted-foreground">Weight</span><span className="font-semibold">{weightDisplay}</span></p>
            <p className="flex justify-between gap-3"><span className="text-muted-foreground">Days</span><span className="font-semibold">{daysPerWeek} per week</span></p>
            <p className="flex justify-between gap-3"><span className="text-muted-foreground">Session</span><span className="font-semibold">{minutes} min</span></p>
            <p className="flex justify-between gap-3"><span className="text-muted-foreground">Style</span><span className="font-semibold capitalize">{types.join(', ') || 'Mixed'}</span></p>
            <p className="flex justify-between gap-3"><span className="text-muted-foreground">Equipment</span><span className="font-semibold capitalize text-right">{(equipment.length ? equipment.map((id) => equipmentOptions.find(o=>o.id===id)?.label || id).join(', ') : 'Not set')}</span></p>
          </div>
          <p className="text-center text-xs leading-relaxed text-muted-foreground">
            You&rsquo;ll land on Home with today&rsquo;s workout front and centre. Everything can be changed later.
          </p>
        </div>
      );
    }

    if (current === 'tour') {
      return (
        <div className="space-y-4">
          <div className="mb-6 text-center">
            <Home className="mx-auto mb-3 h-10 w-10 text-accent-ink" />
            <h2 className="text-2xl font-bold">A quick look around</h2>
            <p className="mt-1 text-sm text-muted-foreground">Next, Uttar AI will walk you through Home, starting with your first check-in.</p>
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
    <div className="fixed inset-0 z-[80] overflow-y-auto bg-background safe-p-lg">
      <div className="flex min-h-full w-full items-center justify-center py-6">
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
        <p className="mt-6 text-center text-[11px] text-muted-foreground">
          You can change these choices later in Profile settings.
        </p>
        <div className="mt-3 flex gap-3">
          {currentStep > 0 && (
            <Button variant="secondary" onClick={() => setStep((s) => Math.max(0, s - 1))} className="rounded-xl" aria-label="Back">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          )}
          <Button className="h-12 flex-1 rounded-xl font-semibold" disabled={!canNext || saving}
            onClick={() => currentStep < STEP_IDS.length - 1 ? setStep((s) => s + 1) : handleFinish()}>
            {saving ? 'Saving…' : currentStep < STEP_IDS.length - 1 ? 'Continue' : 'Start the tour'}
            {!saving && <ArrowRight className="ml-2 h-4 w-4" />}
          </Button>
        </div>
      </div>
      </div>
    </div>
  );
}
