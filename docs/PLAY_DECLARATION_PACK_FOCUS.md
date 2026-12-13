# Play Console declaration pack — Focus Mode (1.5.0 / vc11)

Ready-to-paste answers for the Play Console declarations that Focus Mode
triggers. Do not submit the 1.5.0 AAB until these are filled in; the
`specialUse` foreground-service declaration is shown at upload time and a
wrong/missing entry blocks the release.

App: **Uttar Fitness** · package `com.uttar.fitness`
Privacy policy: `https://xfit-bpe.pages.dev/privacy` (currently §12
Leaderboards, matching 1.4.0). Add the Focus section below as §12 and
renumber Leaderboards to §13 when vc11 is submitted.

### Privacy section to add with vc11

```html
<section className="space-y-2"><h2 className="text-base font-semibold text-foreground">12. Focus Mode and App Locking (Android)</h2><p>Focus Mode is an optional Android feature. To detect which app is in front, it asks for Android Usage Access, and to draw the lock screen over the apps you choose it asks for the &ldquo;Display over other apps&rdquo; permission. Both are granted by you in Android Settings and can be revoked at any time. The list of apps you choose, the active session, and the permission state are stored only on your device &mdash; they are never uploaded, and no app-usage data is sent to us or used for advertising. Focus Mode never locks the system dialer, the in-call screen, emergency calling, the home screen, Android Settings or Uttar Fitness itself, and a 10-second hold ends a session at any time. If you turn the feature off or revoke a permission, app locking stops.</p></section>
```

---

## 1. Foreground service — `specialUse`

**Where:** Play Console → App content → Foreground service permissions
(also surfaced during upload for apps targeting Android 14+).

**Permission:** `android.permission.FOREGROUND_SERVICE_SPECIAL_USE`

**Service subtype description (paste):**

> User-initiated focus sessions: while a session the user started is active,
> Uttar Fitness detects when one of the user's chosen distracting apps is
> opened and shows a full-screen lock until the user completes the fitness
> activity in Uttar Fitness. The service runs only during an active session,
> shows an ongoing notification, and stops when the session completes, is
> turned off, or the app is force-stopped. It never runs in the background
> outside a user-started session.

**Declaration question answers:**

| Console question | Answer |
| --- | --- |
| Which foreground service type? | `specialUse` |
| What does the service do? | Watches the current foreground app during a user-started Focus session and shows the lock overlay over apps the user selected. |
| Why can't a less-restricted type be used? | The feature needs continuous foreground-app detection for a short, user-initiated session; no other FGS type covers "digital wellbeing / app gating". |
| When does it start/stop? | Starts when the user taps Start check-in with app locking enabled; stops on session completion, the user turning it off, the 10-second emergency hold, or app force-stop. |
| Is the notification visible? | Yes — ongoing low-importance notification "Focus Mode is on" with a link back to the app. |

**Demo video / screenshots to attach:** start a session with two apps
selected → open one → lock overlay → complete the check-in → apps unlock.
Also show the notification and the Profile → Focus Mode stop path.

---

## 2. Usage access — `PACKAGE_USAGE_STATS`

**Where:** App content → Sensitive app permissions → Usage access (the
questionnaire appears for new declarations; keep the answers consistent with
the store listing).

**Justification (paste):**

> Usage access is used only while the user has an active Focus Mode session.
> It identifies which app is currently in the foreground so the app can show
> a lock screen over the specific distracting apps the user chose. The data
> is processed on-device in real time, is never stored beyond the active
> session, is never uploaded or shared, and is not used for advertising or
> analytics. The feature is optional; denying usage access leaves the rest of
> the app fully usable (Focus Mode runs as an in-app check-in without
> locking).

**Demo steps:** Profile → Focus Mode → grant usage access → pick apps →
start → show lock over a chosen app, then show Settings/dialer are never
blocked.

---

## 3. Display over other apps — `SYSTEM_ALERT_WINDOW`

No separate Play Console form, but include it in the review notes and the
Data Safety explanation. Play policy check: overlays must be user-initiated,
non-deceptive, dismissible, and must not impersonate system UI.

**Reviewer note (paste into "Notes for review"):**

> Focus Mode uses a full-screen overlay instead of a second activity because
> Android 10+ blocks background activity starts. The overlay is shown only
> during a session the user explicitly starts, only over apps the user
> selected, and never over the dialer, in-call screen, emergency UI, home
> screen, Settings or Uttar Fitness. It can be dismissed by completing the
> activity, by holding the on-screen emergency control for 10 seconds, or by
> turning Focus Mode off. The permission is requested in context with an
> explanation and can be revoked in Android Settings.

---

## 4. Data Safety

Focus Mode collects **nothing** off-device: selected packages, session state
and permission state live in app-private storage only. The declarations
below are for the whole app (Health Connect + AI + social), updated for the
1.4.0/1.5.0 train.

| Data type | Collected | Shared | Purpose | Notes |
| --- | --- | --- | --- | --- |
| Personal info → Email address | Yes | No | Account management | Google sign-in |
| Personal info → Name / profile photo | Yes | No | Account, optional leaderboard avatar | From Google account |
| Personal info → User IDs | Yes | Yes (other opted-in users) | Leaderboard handle | Only if the user joins; opt-in |
| Health and fitness | Yes | No | App functionality | Health Connect reads, explicit per-metric permission, never shared |
| App activity → Fitness actions | Yes | Yes (XP totals only) | Leaderboard | XP/level/streak/activity counts; no raw logs or health values |
| App activity → In-app search history | No | No | — | — |
| App activity → Other user-generated content | Yes | Yes (handle, optional avatar) | Leaderboard | Opt-in |
| Messages → Other in-app messages | No | No | — | No DMs |
| Photos and videos | Yes (optional) | No | Food photo logging, form check | Sent to Gemini for the answer, not retained by us |
| Audio → Voice | No (on-device speech) | No | Rep counting | Not recorded or sent |
| App info and performance → Crash logs / diagnostics | No | No | — | — |
| Device or other IDs | No | No | — | — |

**Security practices:** data encrypted in transit (HTTPS); users can request
deletion in-app (Profile → Delete account) and the app deletes the account
data; leaderboard leave removes handle/profile/friend code immediately.

**Health Connect disclosure:** the Play Health Connect declaration already
lists read-only steps, distance, heart rate, sleep, oxygen saturation and
weight; no writes. Focus Mode does not read or write health data.

---

## 5. Store listing / permission disclosure copy

Suggested short blurb for the Play listing (Focus Mode):

> **Focus Mode (Android, optional):** choose distracting apps to lock while
> you do a short camera-counted workout. Uses Android Usage Access and
> "Display over other apps" only during a session you start. Emergency calls,
> the dialer, Home and Settings are never blocked. Everything stays on your
> device.

---

## 6. Pre-submission checklist (vc11)

- [ ] Privacy policy updated with the §12 Focus Mode section (renumber Leaderboards to §13) before submitting vc11
- [ ] FGS `specialUse` declaration submitted with the description above
- [ ] Usage-access sensitive-permission declaration submitted
- [ ] Data Safety form updated (social + Focus rows above)
- [ ] Content rating unchanged (no user-generated free text, no DMs)
- [ ] Reviewer notes include the overlay + emergency carve-outs
- [ ] Demo video recorded (session → lock → complete → unlock; Settings and
      dialer shown unblocked; emergency hold shown)
- [ ] Closed-test on the BLU friend device: background/killed-process
      behaviour, battery optimization, re-raise after Home/recents
- [ ] Android 13/14 spot-check (FGS type + overlay behaviour)
