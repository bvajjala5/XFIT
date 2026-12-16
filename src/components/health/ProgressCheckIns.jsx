import { useMemo, useRef, useState } from 'react';
import { collection, deleteDoc, deleteField, doc, getDocs, limit, orderBy, query, setDoc } from 'firebase/firestore/lite';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Camera, ImagePlus, Loader2, Lock, Minus, Ruler, Sparkles, Trash2, TrendingDown, TrendingUp,
} from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { db } from '@/lib/firestore';
import { useAuth } from '@/lib/AuthContext';
import useProPlan from '@/hooks/useProPlan';
import ProPaywallSheet from '@/components/profile/ProPaywallSheet';
import { localDateStr } from '@/lib/utils';
import { callAI, isAIProxyConfigured } from '@/lib/ai';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

const MAX_PHOTO_CHARS = 700_000; // comfortably below Firestore's 1 MiB document limit
const AI_OPT_IN_KEY = 'xfit_progress_ai_opt_in';

function readAiOptIn() {
  try { return localStorage.getItem(AI_OPT_IN_KEY) === '1'; } catch { return false; }
}
function writeAiOptIn(value) {
  try { localStorage.setItem(AI_OPT_IN_KEY, value ? '1' : '0'); } catch {}
}
function dataUrlToImagePart(dataUrl) {
  const m = String(dataUrl || '').match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
  if (!m) return null;
  return { mimeType: m[1], data: m[2] };
}

function today() {
  return localDateStr();
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Could not read that image'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not open that image'));
    image.src = src;
  });
}

/**
 * Compress a progress photo on the device before saving it into the user's
 * private check-in document. Photos never leave the account: the Firestore
 * rules only allow the owner to read this subcollection.
 */
async function compressPhoto(file) {
  if (!file || !file.type?.startsWith('image/')) {
    throw new Error('Choose an image file');
  }
  const original = await readAsDataUrl(file);
  const image = await loadImage(original);
  let maxSide = 960;
  let quality = 0.72;
  let dataUrl = '';
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not prepare that image');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (dataUrl.length <= MAX_PHOTO_CHARS) break;
    maxSide = Math.round(maxSide * 0.75);
    quality = Math.max(0.45, quality - 0.12);
  }
  if (dataUrl.length > MAX_PHOTO_CHARS) {
    throw new Error('That photo is too large — try a smaller one.');
  }
  return dataUrl;
}

const MEASUREMENTS = [
  { key: 'waist_cm', label: 'Waist', placeholder: 'cm' },
  { key: 'chest_cm', label: 'Chest', placeholder: 'cm' },
  { key: 'arms_cm', label: 'Arms', placeholder: 'cm' },
  { key: 'thighs_cm', label: 'Thighs', placeholder: 'cm' },
];

const EMPTY_FORM = {
  weight: '',
  waist_cm: '',
  chest_cm: '',
  arms_cm: '',
  thighs_cm: '',
  notes: '',
  photo: '',
};

function CheckInCard({ entry, unit, onDelete, onFeedback, feedbackLoading, feedbackText }) {
  const values = [
    entry.weight != null ? `${entry.weight} ${entry.weight_unit || unit}` : null,
    ...MEASUREMENTS.map((measure) =>
      entry[measure.key] != null ? `${measure.label} ${entry[measure.key]} cm` : null),
  ].filter(Boolean);

  return (
    <div className="overflow-hidden rounded-2xl glass">
      {entry.photo && (
        <img src={entry.photo} alt={`Progress check-in ${entry.date}`} className="h-44 w-full object-cover" />
      )}
      <div className="space-y-2 p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-bold">
            {new Date(`${entry.date}T12:00:00`).toLocaleDateString(undefined, {
              month: 'short', day: 'numeric', year: 'numeric',
            })}
          </p>
          <div className="flex items-center gap-1">
            {entry.photo && onFeedback && (
              <button
                type="button"
                onClick={() => onFeedback(entry)}
                disabled={feedbackLoading}
                aria-label={`Get AI feedback for ${entry.date}`}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 text-[10px] font-semibold text-accent-ink transition-colors hover:bg-primary/10 disabled:opacity-50"
              >
                {feedbackLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                AI feedback
              </button>
            )}
            <button
              type="button"
              onClick={() => onDelete(entry)}
              aria-label={`Delete check-in from ${entry.date}`}
              className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        {values.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {values.map((value) => (
              <span key={value} className="rounded-full bg-card px-2 py-0.5 text-[10px] font-semibold ring-1 ring-border/60">
                {value}
              </span>
            ))}
          </div>
        )}
        {entry.notes && <p className="text-[11px] leading-relaxed text-muted-foreground">{entry.notes}</p>}
        {feedbackText && (
          <div className="rounded-xl border border-primary/20 bg-primary/5 p-2.5">
            <p className="mb-1 flex items-center gap-1 text-[10px] font-bold text-accent-ink"><Sparkles className="h-3 w-3" /> Uttar AI feedback</p>
            <p className="whitespace-pre-wrap text-[11px] leading-relaxed text-muted-foreground">{feedbackText}</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function ProgressCheckIns({ userId }) {
  const { userData } = useAuth();
  const qc = useQueryClient();
  const fileRef = useRef(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [aiOptIn, setAiOptIn] = useState(readAiOptIn);
  const [feedbackById, setFeedbackById] = useState({});
  const plan = useProPlan();
  const isPro = plan?.plan === 'pro';
  const photoFeedbackLimit = isPro ? 25 : 4;
  const photoMonthKey = `xfit_photo_feedback_${new Date().toISOString().slice(0, 7)}`;
  const [photoFeedbackUsed, setPhotoFeedbackUsed] = useState(() => {
    try { return Number(localStorage.getItem(photoMonthKey)) || 0; } catch { return 0; }
  });
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [feedbackLoadingId, setFeedbackLoadingId] = useState(null);
  const unit = userData?.weight_unit === 'kg'
    || (typeof localStorage !== 'undefined' && localStorage.getItem('xfit_weight_unit') === 'kg')
    ? 'kg'
    : 'lbs';

  const queryKey = ['progress-checkins', userId];
  const { data: entries = [], isLoading } = useQuery({
    queryKey,
    queryFn: async () => {
      if (!userId) return [];
      const snap = await getDocs(query(
        collection(db, 'users', userId, 'progressCheckins'),
        orderBy('date', 'desc'),
        limit(30),
      ));
      return snap.docs.map((entry) => ({ id: entry.id, ...entry.data() }));
    },
    enabled: !!userId,
  });

  const todayEntry = useMemo(() => entries.find((entry) => entry.date === today()), [entries]);

  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const pickPhoto = async (file) => {
    if (!file) return;
    setPreparing(true);
    try {
      const photo = await compressPhoto(file);
      setRemovePhoto(false);
      set('photo', photo);
    } catch (error) {
      toast.error(error?.message || 'Could not prepare that photo');
    } finally {
      setPreparing(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const toggleAiOptIn = () => {
    const next = !aiOptIn;
    if (next) {
      const ok = window.confirm(
        'AI progress photo feedback (opt-in)\n\nIf you turn this on, a progress photo you choose will be sent to Uttar AI only when you tap “AI feedback”. It is used to give fitness-form/progress suggestions and is not saved as an AI chat.\n\nYour saved check-ins stay private in your account. You can turn this off any time.'
      );
      if (!ok) return;
    }
    setAiOptIn(next);
    writeAiOptIn(next);
    if (!next) toast('AI photo feedback turned off');
    else toast.success('AI photo feedback enabled');
  };

  const requestFeedback = async (entry) => {
    if (!aiOptIn || !entry?.photo || feedbackLoadingId) return;
    if (photoFeedbackUsed >= photoFeedbackLimit) {
      toast.error(`Monthly AI photo feedback limit reached (${photoFeedbackLimit} this month)`, isPro ? undefined : { description: 'Uttar Pro raises this to 25 a month.' });
      if (!isPro) setPaywallOpen(true);
      return;
    }
    const image = dataUrlToImagePart(entry.photo);
    if (!image) {
      toast.error('This photo can’t be sent for feedback. Try re-saving it.');
      return;
    }
    if (!isAIProxyConfigured()) {
      toast.error('AI coach is not configured right now.');
      return;
    }
    setFeedbackLoadingId(entry.id);
    try {
      const measurements = MEASUREMENTS
        .map((m) => (entry[m.key] != null ? `${m.label}: ${entry[m.key]} cm` : null))
        .filter(Boolean)
        .join(', ');
      const weight = entry.weight != null ? `${entry.weight} ${entry.weight_unit || unit}` : 'not recorded';
      const notes = entry.notes ? String(entry.notes).slice(0, 240) : 'none';
      const text = await callAI({
        system: [
          'You are Uttar AI, a cautious fitness coach.',
          'The user explicitly opted in to get feedback on their own progress photo.',
          'Give practical, respectful, non-medical feedback: posture/presentation cues visible in the photo, what to track next, and 2-3 actionable training/nutrition habits.',
          'Do not guess body fat %, weight, age, ethnicity, or health conditions. Do not shame. Do not give medical diagnosis.',
          'Be specific but kind. Keep it under 120 words. Use short bullet points.',
        ].join(' '),
        messages: [{
          role: 'user',
          content: `Progress check-in (${entry.date}). Weight: ${weight}. Measurements: ${measurements || 'none'}. Note: ${notes}. Please review this progress photo and suggest what I can improve.`,
        }],
        image,
        maxTokens: 350,
        mode: 'chat',
        timeoutMs: 30000,
      });
      setFeedbackById((prev) => ({ ...prev, [entry.id]: String(text || '').trim() }));
      setPhotoFeedbackUsed((prev) => {
        const next = prev + 1;
        try { localStorage.setItem(photoMonthKey, String(next)); } catch { /* ignore */ }
        return next;
      });
    } catch (error) {
      toast.error(error?.message || 'Could not get AI feedback');
    } finally {
      setFeedbackLoadingId(null);
    }
  };

  const save = async () => {
    if (!userId || saving) return;
    const weight = form.weight === '' ? null : Number(form.weight);
    if (weight != null && (!Number.isFinite(weight) || weight <= 0)) {
      toast.error('Enter a valid weight');
      return;
    }
    const measurements = {};
    for (const measure of MEASUREMENTS) {
      const raw = form[measure.key];
      if (raw === '') continue;
      const value = Number(raw);
      if (!Number.isFinite(value) || value <= 0) {
        toast.error(`Enter a valid ${measure.label.toLowerCase()} measurement`);
        return;
      }
      measurements[measure.key] = value;
    }
    if (weight == null && !Object.keys(measurements).length && !form.photo && !form.notes.trim()
      && !(removePhoto && todayEntry?.photo)) {
      toast.error('Add a photo, a measurement or a note');
      return;
    }
    setSaving(true);
    try {
      await setDoc(doc(db, 'users', userId, 'progressCheckins', today()), {
        date: today(),
        ...(weight != null ? { weight, weight_unit: unit } : {}),
        ...measurements,
        ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
        ...(form.photo ? { photo: form.photo } : {}),
        ...(removePhoto && !form.photo ? { photo: deleteField() } : {}),
        updatedAt: new Date(),
      }, { merge: true });
      qc.invalidateQueries({ queryKey });
      setForm(EMPTY_FORM);
      setRemovePhoto(false);
      toast.success('Progress check-in saved privately');
    } catch (error) {
      console.error('Could not save progress check-in:', error);
      toast.error('Could not save the check-in');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (entry) => {
    if (!userId) return;
    // A progress photo cannot be recovered once deleted, so ask first.
    if (!window.confirm('Delete this check-in? The photo and measurements cannot be recovered.')) return;
    try {
      await deleteDoc(doc(db, 'users', userId, 'progressCheckins', entry.id));
      qc.invalidateQueries({ queryKey });
      toast.success('Check-in deleted');
    } catch {
      toast.error('Could not delete that check-in');
    }
  };

  const chartUnit = entries.find((entry) => entry.weight != null)?.weight_unit || unit;
  const chartData = [...entries]
    .filter((entry) => entry.weight != null || entry.waist_cm != null)
    .reverse()
    .map((entry) => ({
      date: new Date(`${entry.date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
      // Never plot one unit's numbers on another unit's line after a unit switch.
      weight: entry.weight != null && (entry.weight_unit || unit) === chartUnit ? entry.weight : null,
      waist: entry.waist_cm ?? null,
    }));

  const latest = entries[0];
  const previous = entries[1];
  const weightDiff = latest?.weight != null && previous?.weight != null
    ? Number((latest.weight - previous.weight).toFixed(1))
    : null;
  const TrendIcon = weightDiff == null ? Minus : weightDiff > 0 ? TrendingUp : weightDiff < 0 ? TrendingDown : Minus;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl glass p-4">
        <div className="flex items-start gap-2">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-accent-ink" />
          <div>
            <p className="text-sm font-bold">Private progress check-ins</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
              Photos, measurements and notes stay on your account. They are never shown on the
              leaderboard or shared with friends.
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {latest?.weight != null && (
            <span className="inline-flex items-center gap-1 rounded-full bg-card px-2.5 py-1 text-[11px] font-bold ring-1 ring-border/60">
              {latest.weight} {latest.weight_unit || unit}
              <TrendIcon className={`h-3 w-3 ${weightDiff == null ? 'text-muted-foreground' : weightDiff > 0 ? 'text-red-400' : 'text-green-400'}`} />
            </span>
          )}
          {todayEntry && (
            <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-bold text-accent-ink">
              Logged today
            </span>
          )}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="text-[10px] font-semibold text-muted-foreground">Weight ({unit})</span>
            <Input
              type="number"
              inputMode="decimal"
              value={form.weight}
              onChange={(event) => set('weight', event.target.value)}
              placeholder={todayEntry?.weight != null ? String(todayEntry.weight) : '—'}
              className="h-11 rounded-xl border-border/60 bg-background"
            />
          </label>
          {MEASUREMENTS.map((measure) => (
            <label key={measure.key} className="space-y-1">
              <span className="text-[10px] font-semibold text-muted-foreground">{measure.label} (cm)</span>
              <Input
                type="number"
                inputMode="decimal"
                value={form[measure.key]}
                onChange={(event) => set(measure.key, event.target.value)}
                placeholder={todayEntry?.[measure.key] != null ? String(todayEntry[measure.key]) : measure.placeholder}
                className="h-11 rounded-xl border-border/60 bg-background"
              />
            </label>
          ))}
        </div>

        <label className="mt-2 block space-y-1">
          <span className="text-[10px] font-semibold text-muted-foreground">Notes</span>
          <textarea
            value={form.notes}
            onChange={(event) => set('notes', event.target.value)}
            rows={2}
            maxLength={500}
            placeholder="How do you feel? Energy, sleep, training notes…"
            className="w-full resize-none rounded-xl border border-border/60 bg-background px-3 py-2 text-sm outline-none focus:border-primary/60"
          />
        </label>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={(event) => { void pickPhoto(event.target.files?.[0]); }}
          />
          <Button
            type="button"
            variant="secondary"
            className="h-10 gap-1.5 rounded-xl px-3 text-xs"
            onClick={() => fileRef.current?.click()}
            disabled={preparing || saving}
          >
            {preparing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
            {form.photo ? 'Replace photo' : 'Add photo'}
          </Button>
          {form.photo && (
            <button
              type="button"
              onClick={() => { set('photo', ''); setRemovePhoto(true); }}
              className="text-[11px] font-semibold text-muted-foreground underline-offset-2 hover:underline"
            >
              Remove photo
            </button>
          )}
          <Button
            type="button"
            className="ml-auto h-10 gap-1.5 rounded-xl px-4 text-xs"
            onClick={save}
            disabled={saving || preparing}
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Ruler className="h-3.5 w-3.5" />}
            {saving ? 'Saving…' : 'Save check-in'}
          </Button>
        </div>

        {form.photo && (
          <div className="mt-2 flex items-center gap-2 rounded-xl border border-border/50 bg-card p-2">
            <img src={form.photo} alt="New progress check-in preview" className="h-16 w-16 rounded-lg object-cover" />
            <p className="flex-1 text-[10px] leading-snug text-muted-foreground">
              Stored privately in your account. Remove it any time.
            </p>
          </div>
        )}
      </div>

      {chartData.length > 1 && (
        <div className="rounded-2xl glass p-4">
          <p className="text-xs font-bold">Trend</p>
          <ResponsiveContainer width="100%" height={150}>
            <LineChart data={chartData} margin={{ top: 8, right: 4, left: -28, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
              <XAxis dataKey="date" tick={{ fontSize: 9, fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
              <YAxis tick={{ fontSize: 9, fill: 'hsl(var(--muted-foreground))' }} axisLine={false} tickLine={false} domain={['auto', 'auto']} />
              <Tooltip contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 12, fontSize: 12 }} />
              <Line type="monotone" dataKey="weight" name={`Weight (${chartUnit})`} stroke="hsl(var(--primary))" strokeWidth={2.5} dot={{ r: 3 }} connectNulls />
              <Line type="monotone" dataKey="waist" name="Waist (cm)" stroke="hsl(150,60%,45%)" strokeWidth={2} dot={{ r: 3 }} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-accent-ink" />
            <h3 className="text-xs font-bold">Recent check-ins</h3>
          </div>
          <button
            type="button"
            onClick={toggleAiOptIn}
            className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-full border px-2.5 text-[10px] font-semibold transition-colors ${aiOptIn ? 'border-primary/40 bg-primary/10 text-accent-ink' : 'border-border/60 bg-secondary/40 text-muted-foreground'}`}
            aria-pressed={aiOptIn}
            aria-label={aiOptIn ? 'Turn off AI photo feedback' : 'Turn on AI photo feedback'}
            title="Opt in to get Uttar AI feedback on a progress photo"
          >
            <Sparkles className="h-3 w-3" />
            {aiOptIn ? 'AI feedback on' : 'AI feedback (opt-in)'}
          </button>
        </div>
        {aiOptIn && (
          <p className="text-[10px] leading-snug text-muted-foreground">
            Tap <span className="font-semibold text-accent-ink">AI feedback</span> on a photo check-in to get private suggestions. Photos are only sent when you tap.
          </p>
        )}
        {aiOptIn && (
          <p className="text-[10px] text-muted-foreground">
            {photoFeedbackUsed} of {photoFeedbackLimit} AI photo feedbacks used this month{isPro ? '' : ' \u00b7 Pro raises this to 25'}
          </p>
        )}
        {isLoading ? (
          <div className="h-24 animate-pulse rounded-2xl bg-secondary/40" />
        ) : entries.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border/60 px-4 py-6 text-center text-xs text-muted-foreground">
            No check-ins yet. Add a photo or measurement to start your private progress log.
          </p>
        ) : (
          entries.map((entry) => (
            <CheckInCard
              key={entry.id}
              entry={entry}
              unit={unit}
              onDelete={remove}
              onFeedback={aiOptIn ? requestFeedback : null}
              feedbackLoading={feedbackLoadingId === entry.id}
              feedbackText={feedbackById[entry.id] || ''}
            />
          ))
        )}
      </div>
      <ProPaywallSheet
        open={paywallOpen}
        onClose={() => setPaywallOpen(false)}
        email={userData?.email || ''}
        isPro={isPro}
        proUntil={plan?.proUntil || null}
        daysLeft={plan?.daysLeft || 0}
      />
    </div>
  );
}
