import { useEffect, useState } from 'react'
import {
  X,
  ShieldCheck,
  ShieldOff,
  Ban,
  RotateCcw,
  Mail,
  Fingerprint,
  CalendarClock,
  Activity,
  Dumbbell,
  LogIn,
  Gift,
} from 'lucide-react'
import { api } from '../lib/api.js'
import { formatDate, formatDateTime, timeAgo, goalLabel, formatDuration } from '../lib/format.js'
import { Avatar, Badge, Spinner, ConfirmDialog, useToast } from './ui.jsx'

const COUNT_LABELS = {
  workouts: 'Workouts',
  customWorkouts: 'Custom plans',
  healthLogs: 'Health logs',
  runs: 'Runs',
  weightLogs: 'Weight logs',
  checkins: 'Check-ins',
  progressCheckins: 'Progress check-ins',
  schedule: 'Scheduled days',
  followers: 'Followers',
  customFoods: 'Custom foods',
  analyticsDays: 'Analytics days',
}

export default function UserDrawer({ uid, onClose, onChanged, onError }) {
  const toast = useToast()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [roleDraft, setRoleDraft] = useState('user')
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(null)
  const [giftNote, setGiftNote] = useState('')

  useEffect(() => {
    let alive = true
    setLoading(true)
    setData(null)
    api
      .getUser(uid)
      .then((result) => {
        if (!alive) return
        setData(result)
        setRoleDraft(result.role)
      })
      .catch((error) => onError(error.message))
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [uid, onError])

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const saveRole = async () => {
    if (!data || roleDraft === data.role) return
    setBusy(true)
    try {
      await api.setRole(uid, roleDraft)
      setData((prev) => ({ ...prev, role: roleDraft }))
      toast({ tone: 'success', title: 'Role updated', message: `${data.email || uid} is now ${roleDraft}.` })
      onChanged()
    } catch (error) {
      toast({ tone: 'danger', title: 'Could not change role', message: error.message })
    } finally {
      setBusy(false)
    }
  }

  const toggleSuspended = async () => {
    if (!data) return
    const next = !data.disabled
    setBusy(true)
    try {
      await api.setSuspended(uid, next)
      setData((prev) => ({ ...prev, disabled: next }))
      toast({
        tone: next ? 'warning' : 'success',
        title: next ? 'Account suspended' : 'Account restored',
        message: `${data.email || uid} ${next ? 'can no longer sign in' : 'can sign in again'}.`,
      })
      onChanged()
    } catch (error) {
      toast({ tone: 'danger', title: 'Could not update account', message: error.message })
    } finally {
      setBusy(false)
      setConfirm(null)
    }
  }

  const doSendGift = async () => {
    if (!data) return
    setBusy(true)
    try {
      const result = await api.giftUttarPro(uid, giftNote)
      toast({ tone: 'success', title: 'Gift sent', message: `Uttar Pro (${result.days} days \u00b7 ${result.dailyLimit} AI uses/day) sent to ${data.email || uid}.` })
      setGiftNote('')
      onChanged()
    } catch (error) {
      toast({ tone: 'danger', title: 'Could not send gift', message: error.message })
    } finally {
      setBusy(false)
      setConfirm(null)
    }
  }

  const sendGift = () => {
    if (!data) return
    if (data.plan?.tier === 'pro' && data.plan.proUntil) {
      if (data.plan.viaPaid) {
        setConfirm({
          action: 'gift',
          tone: 'success',
          label: 'Send gift anyway',
          title: 'Send a gift during a paid plan?',
          message: `${data.email || uid} has a paid Uttar Pro subscription through ${formatDate(data.plan.proUntil)}. A gift adds 30 days from acceptance, but paid coverage still runs to its own end date — the gift only extends Pro if it outlasts the paid period.`,
        })
        return
      }
      const extended = new Date(Date.parse(data.plan.proUntil) + 30 * 24 * 60 * 60 * 1000)
      setConfirm({
        action: 'gift',
        tone: 'success',
        label: 'Send gift anyway',
        title: 'Extend their Pro?',
        message: `${data.email || uid} already has Uttar Pro until ${formatDate(data.plan.proUntil)} (${data.plan.daysLeft} days left). Sending another gift adds 30 days on top \u2014 coverage would extend to ${formatDate(extended.toISOString())} if they accept.`,
      })
      return
    }
    void doSendGift()
  }

  return (
    <div className="drawer-backdrop" onClick={onClose} role="presentation">
      <aside
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-label="User details"
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" className="drawer-close" onClick={onClose} aria-label="Close details">
          <X size={18} />
        </button>

        {loading || !data ? (
          <div className="panel-loading drawer-loading">
            <Spinner label="Loading user" /> <span>Loading user…</span>
          </div>
        ) : (
          <>
            <header className="drawer-head">
              <Avatar name={data.fullName} email={data.email} src={data.profilePicture} size={56} />
              <div className="drawer-head-text">
                <h2 className="drawer-name">{data.fullName || data.displayName || 'Unnamed user'}</h2>
                <p className="drawer-email">{data.email || 'No email'}</p>
                <div className="drawer-badges">
                  <Badge tone={data.role === 'admin' ? 'purple' : 'neutral'}>{data.role === 'admin' ? 'Admin' : 'User'}</Badge>
                  <Badge tone={data.disabled ? 'red' : 'green'}>{data.disabled ? 'Suspended' : 'Active'}</Badge>
                  {data.emailVerified ? <Badge tone="cyan">Verified</Badge> : <Badge tone="amber">Unverified</Badge>}
                </div>
              </div>
            </header>

            <section className="drawer-section">
              <h3 className="drawer-section-title">Access &amp; security</h3>
              <div className="field-row">
                <label className="field">
                  <span className="field-label">Role</span>
                  <select value={roleDraft} onChange={(event) => setRoleDraft(event.target.value)} disabled={busy}>
                    <option value="user">User</option>
                    <option value="admin">Admin</option>
                  </select>
                </label>
                <button
                  type="button"
                  className="btn btn-primary field-action"
                  onClick={saveRole}
                  disabled={busy || roleDraft === data.role}
                >
                  {data.role === 'admin' ? <ShieldCheck size={15} /> : <ShieldOff size={15} />}
                  Save role
                </button>
              </div>
              <p className="field-hint">
                Admin is a Firebase Auth custom claim (<code>admin: true</code>) — the same check the app&apos;s
                <code> firestore.rules</code> uses.
              </p>

              <button
                type="button"
                className={`btn ${data.disabled ? 'btn-success' : 'btn-danger'} btn-block`}
                onClick={() =>
                  setConfirm(
                    data.disabled
                      ? { title: 'Restore account', message: `Allow ${data.email || uid} to sign in again?`, label: 'Restore access', tone: 'success' }
                      : { title: 'Suspend account', message: `Disable sign-in for ${data.email || uid}? Their data is kept and they can be restored later.`, label: 'Suspend account', tone: 'danger' },
                  )
                }
                disabled={busy}
              >
                {data.disabled ? <RotateCcw size={15} /> : <Ban size={15} />}
                {data.disabled ? 'Restore access' : 'Suspend account'}
              </button>
            </section>

            <section className="drawer-section">
              <h3 className="drawer-section-title"><Gift size={14} /> Gift Uttar Pro</h3>
              <p className="field-hint" style={{ marginTop: 0 }}>
                Gifts the full Uttar Pro pack — 30 days at 500 AI uses a day
                (free is 50/day) — starting when they accept. They get an
                in-app gift message to accept or decline.
              </p>
              {data.plan?.tier === 'pro' ? (
                <p className="field-hint">
                  Currently <strong>Uttar Pro</strong> until {formatDate(data.plan.proUntil)} · {data.plan.daysLeft} days left.
                  {data.plan.viaPaid ? ' Paid subscription active.' : ' Another accepted gift stacks +30 days.'}
                </p>
              ) : (
                <p className="field-hint">Currently on the <strong>free</strong> plan (50 AI uses/day).</p>
              )}
              <button type="button" className={`btn btn-primary btn-block`} onClick={sendGift} disabled={busy}>
                <Gift size={15} /> {data.plan?.tier === 'pro' ? 'Send another gift (+30 days)' : 'Send Uttar Pro gift'}
              </button>
              <label className="field" style={{ marginTop: 10 }}>
                <span className="field-label">Note (optional)</span>
                <input
                  type="text"
                  maxLength={200}
                  value={giftNote}
                  onChange={(e) => setGiftNote(e.target.value)}
                  placeholder="Optional note for this gift"
                  disabled={busy}
                />
              </label>
            </section>

            <section className="drawer-section">
              <h3 className="drawer-section-title">Identity</h3>
              <dl className="detail-list">
                <div><dt><Fingerprint size={14} /> UID</dt><dd className="mono">{data.uid}</dd></div>
                <div><dt><Mail size={14} /> Provider</dt><dd>{data.provider}</dd></div>
                <div><dt><CalendarClock size={14} /> Joined</dt><dd>{formatDateTime(data.createdAt)}</dd></div>
                <div><dt><Activity size={14} /> Last active</dt><dd>{data.lastActiveAt ? `${formatDateTime(data.lastActiveAt)} · ${timeAgo(data.lastActiveAt)}` : 'No activity recorded'}</dd></div>
                <div><dt><LogIn size={14} /> Last sign-in</dt><dd>{data.lastSignInAt ? `${formatDateTime(data.lastSignInAt)} · ${timeAgo(data.lastSignInAt)}` : 'Never'}</dd></div>
                {data.phoneNumber ? <div><dt>Phone</dt><dd>{data.phoneNumber}</dd></div> : null}
              </dl>
            </section>

            <section className="drawer-section">
              <h3 className="drawer-section-title">Profile</h3>
              <dl className="detail-list">
                <div><dt>Fitness goal</dt><dd>{goalLabel(data.fitnessGoal)}</dd></div>
                <div><dt>Experience</dt><dd>{data.experienceLevel ? data.experienceLevel[0].toUpperCase() + data.experienceLevel.slice(1) : 'Not set'}</dd></div>
                <div><dt>Distance unit</dt><dd>{data.distanceUnit || 'Not set'}</dd></div>
                <div><dt>Onboarding</dt><dd>{data.onboardingComplete ? 'Complete' : 'Incomplete'}</dd></div>
                <div><dt>AI uses today</dt><dd>{data.aiUsage?.today ?? '\u2014'} / {data.plan?.tier === 'pro' ? 500 : 50}</dd></div>
                <div><dt>AI uses (30d)</dt><dd>{data.aiUsage?.last30Days ?? '\u2014'}</dd></div>
                <div><dt>Profile doc</dt><dd>{data.hasProfile ? 'Present' : 'Missing'}</dd></div>
              </dl>
            </section>

            <section className="drawer-section">
              <h3 className="drawer-section-title">
                <Activity size={14} /> Activity
              </h3>
              <div className="count-grid">
                {Object.entries(COUNT_LABELS).map(([key, label]) => (
                  <div key={key} className="count-cell">
                    <span className="count-value">{data.counts?.[key] ?? '—'}</span>
                    <span className="count-label">{label}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="drawer-section">
              <h3 className="drawer-section-title">
                <Dumbbell size={14} /> Recent workouts
              </h3>
              {data.recentWorkouts?.length ? (
                <ul className="workout-list">
                  {data.recentWorkouts.map((workout) => (
                    <li key={workout.id}>
                      <div>
                        <p className="workout-name">{workout.workout_title || workout.title || workout.name || 'Workout'}</p>
                        <p className="workout-meta">{formatDate(workout.completedAt)}</p>
                      </div>
                      <div className="workout-stats">
                        <span>{formatDuration(workout.duration_seconds)}</span>
                        <span>{workout.calories_burned || 0} cal</span>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted-text">No workouts logged.</p>
              )}
            </section>
          </>
        )}
      </aside>

      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.title}
        message={confirm?.message}
        confirmLabel={confirm?.label}
        tone={confirm?.tone}
        busy={busy}
        onConfirm={() => { if (confirm?.action === 'gift') void doSendGift(); else void toggleSuspended(); }}
        onCancel={() => setConfirm(null)}
      />
    </div>
  )
}
