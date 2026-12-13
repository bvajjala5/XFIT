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
and permission state live in app-private storage only, so Focus adds no new
Data Safety data types. For social, the live form was walked end-to-end on
2026-12-13 and verified accurate as-is (see
`docs/PLAY_DATA_SAFETY_DRAFT.md` §1.4.0 delta): Play's preview defines
"shared" as shared with third-party companies/organizations, and
leaderboard fields shown to other opted-in users inside our own service
(handle/friend code → User IDs, avatar → Photos, XP/level/streak →
App activity, all collected/optional/not shared) already match. **No Data
Safety form edit is needed for vc11** — do not change the "No data shared
with third parties" answers for social visibility.

| Data type | Collected | Shared | Purpose | Notes |
| --- | --- | --- | --- | --- |
| Personal info → Name, Email address, User IDs | Yes | No | App functionality, Account management | Google sign-in; handle/friend code only if the user joins (opt-in) |
| Location → Precise location | Yes | No | App functionality | Run tracking |
| Messages → Other in-app messages | Yes | No | App functionality, Personalization | AI chat |
| Photos and videos → Photos | Yes | No | App functionality, Account management | Explicit food/form-check stills + Google profile photo |
| Health and fitness → Health info, Fitness info | Yes | No | App functionality, Personalization | Health Connect reads; raw values never shown to other users |
| App info and performance → Diagnostics | Yes | No | Analytics | — |
| Files and docs | Yes | No | App functionality | Run imports |
| App activity → App interactions, Other user-generated content | Yes | No | Analytics / App functionality, Personalization | Includes derived XP/level/streak totals |
| Device or other IDs | Yes | No | App functionality, Developer communications | — |
| Focus Mode (usage access, overlay, selected apps) | **Not collected** | No | — | On-device only during user-started sessions; never uploaded |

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

- [x] Privacy policy updated with the §12 Focus Mode section (Leaderboards renumbered to §13) — in `src/pages/Privacy.jsx` on `main`; publishes with the next website deploy, which must happen **before** the vc11 Play submission
- [x] FGS `specialUse` declaration filled and saved 2026-12-13 (subtype "Other", description from §1, video below) — shows "Ready to send for review"; it rides along with the vc11 submission
- [x] Usage access: no separate declaration form exists in the console (release preview flagged only the FGS error on 2026-12-13); covered by the FGS declaration, reviewer notes and privacy §12
- [x] Data Safety verified 2026-12-13: no form edit needed for social or Focus (see §4 above)
- [x] Content rating re-checked 2026-12-13: existing IARC rating already covers Users Interact + User Content Sharing (can be reported); unchanged
- [ ] Reviewer notes include the overlay + emergency carve-outs (§3 text above, plus the §1 service description) — paste when submitting vc11
- [x] Demo video recorded 2026-12-13 on the API 37 emulator (captioned screenshot-sequence MP4, 27.5s): https://files.catbox.moe/l9d6bd.mp4 — covers picker → camera dialog → active check-in → lock overlay (with logo) → open check-in → emergency-hold unlock → Settings/dialer. (Hardware screenrecord froze on this emulator's headless GPU in every mode tried; frames were captured via screencap at each beat, captioned and stitched. Play's guidance asks for a video demonstrating the trigger steps — a real phone recording via the sideload APK is preferable if available before submission; the declaration form accepts a replacement link any time before sending.)
- [ ] Closed-test on the BLU friend device: background/killed-process
      behaviour, battery optimization, re-raise after Home/recents
- [ ] Android 13/14 spot-check (FGS type + overlay behaviour)

### Demo video shot list (60–90 seconds, phone screen recording)

1. Profile → Focus Mode: grant Usage Access, then Display over other apps (show both system dialogs).
2. Pick two distracting apps (e.g. YouTube, Instagram), tap Start camera check-in.
3. Open a chosen app → lock overlay appears with "Open focus check-in".
4. Tap **Open focus check-in** → lands on the check-in page → complete reps → apps unlock.
5. Reopen the chosen app → usable again.
6. Open Settings and the dialer (dial 911 without calling) → never covered.
7. Start a session again → open a chosen app → show the 10-second emergency hold ending the session and removing the overlay.
8. Show the ongoing "Focus Mode is on" notification, then stop from Profile → Focus Mode.
