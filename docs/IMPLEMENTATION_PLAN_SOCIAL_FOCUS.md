# Implementation plan — Social backend + Focus Mode locking

Status: **plan for approval (2026-12-12)**. No Firestore rules deploy, no backend
deploy, no native build/upload, and no Play change is authorized by this document.
Each phase below names the explicit approval it needs before it starts.

Context: 1.3.2 (versionCode 9) is the first production release, submitted
2026-12-12 and in Play review at time of writing. This plan covers the work
previously labelled "1.3.0 / v6" in `docs/SOCIAL_READINESS.md`, `docs/XP_MODEL_SPEC.md`,
and `ROADMAP.md` §v6, renumbered against shipped reality:

| Release | versionCode | Contents |
| --- | --- | --- |
| 1.3.2 (shipped to closed testing, in production review) | 9 | R8 build, edge-to-edge, Health Connect sync hardening |
| **1.4.0 (proposed)** | **10** | Social backend + Rank UI behind kill switch; Stats range filter if capacity allows |
| **1.5.0 (proposed)** | **11** | Focus Mode V2 Android OS-level app locking |

Splitting social and Focus locking keeps each Play review and rollback small.
Debug symbols (`debugSymbolLevel 'FULL'`) land in the 1.4.0 build config at no
extra version cost.

## 0. Decision already taken (2026-12-12)

Implementation starts now, in parallel with the production review, instead of
waiting idly for the two-week stability gate. The gates in
`docs/SOCIAL_READINESS.md` §1 remain **shipping** gates for production promotion
of social features; coding behind `config/social` (default off) is not blocked
by them. Closed-testing builds may carry the feature earlier.

## 1. Ground rules carried over (unchanged)

- Uttar AI stays free: no paywall, quota, or IAP tied to XP/social/Focus.
- Manual health entries (steps, calories, weight, sleep, food, check-ins)
  earn **zero** XP. Permanent.
- Health XP only from explicit-permission Health Connect reads; server keeps
  aggregates/buckets only, never raw health values.
- Profiles private by default; leaderboard join is a separate explicit action
  requiring a connected health source (existing rule: `leaderboard_opt_in` +
  `health_sources`).
- No fake users, seeded activity, or fabricated social proof.
- No AI writes to social data. AI stays read-only over social state.
- Friend discovery by unique `@handle` or friend code only — never real-name
  or email search.
- Kill switch: `config/social { enabled:false }` hides all social UI and stops
  server writes; it must never block workouts, logging, or AI.

## 2. What exists today (evidence, 2026-12-12)

| Area | State |
| --- | --- |
| Firestore rules | Default-deny (`firestore.rules`); `users/{uid}/**` owner-only; `sharedWorkouts` shows the field-restricted write pattern to copy |
| Cloud Functions | **None — retired.** Gate A proved the project is on the Spark plan (Cloud Functions require Blaze); the `functions/` tree was removed to avoid drift. Social runs on the Worker below |
| Worker | Cloudflare Worker: AI proxy + `/social/*` endpoints over Firestore REST with a service-account secret (`worker/social/`) |
| Workout writes | `src/lib/workoutLogQueue.js` → `setDoc(users/{uid}/workouts/{id})`, client-generated IDs, idempotent overwrites, offline queue |
| Health writes | `healthSyncRunner` merges into `users/{uid}/healthLogs/{date}` with per-field `sources` stamps |
| XP arithmetic | `src/lib/xpPreview.js` is pure/deterministic (health sections only). Reuse verbatim server-side |
| Inventory | `src/lib/userDataInventory.js` + test fail the build if a new user subcollection is used without inventory entry. Deletion/export walkers live in `Profile.jsx` |
| Admin tooling | `admin-desktop/` Electron app (service account, gitignored) already has user search, role change, **suspend/restore**, analytics |
| Rank UI | `src/pages/Ranks.jsx` preview only; opt-in flag exists (`leaderboard_opt_in`), no writes |
| Focus Mode V1 | `src/pages/FocusMode.jsx` + on-device camera rep counting; state in localStorage; honest no-locking copy |
| Stats/body map | Range filter not built; `src/lib/muscleAggregation.js` (+tests) already aggregates muscle groups from logs |
| Privacy page | §5 is stale (says native sync has not shipped). Corrected alongside this plan |

## 3. Track A — Social backend (1.4.0)

### 3.1 Server runtime: decision (2026-12-12)

**Cloud Functions were the first choice and are implemented locally, but the
Gate A deploy proved the project is on the Spark plan (no Blaze), which
Cloud Functions require.** The user elected the fallback instead of upgrading:

**Worker + Firestore REST (Option B, implemented in `worker/social/`).**
The client calls `/social/award-after-write` after log writes; the Worker
re-reads the log document server-side and computes XP itself, so the trust
model is unchanged (the client supplies only a log ID/date, never amounts).
Transactions become REST commits with exists/updateTime preconditions and
retry-on-conflict. The Functions code was removed to avoid two drifting
server implementations (git history retains it; the XP engine moved to
`worker/social/xpEngine.js`, parity-tested against `xpPreview.js`).

### 3.2 Data model

| Path | Writer | Readers |
| --- | --- | --- |
| `users/{uid}/xpEvents/{eventId}` | Server only | Owner |
| `users/{uid}/xpHealthDaily/{date}` | Server only | Owner (delta-award tracker, see §3.3) |
| `users/{uid}` fields `xpTotal`, `level`, `streakDays` | Server only | Owner; rules must reject client writes to these fields |
| `profiles/{uid}` | Server only | Signed-in users (public fields only; hidden when opted out/suspended) |
| `handles/{handle}` | Server only (transaction at join/rename) | Anyone signed-in (existence check) |
| `friendCodes/{code}` → `uid` | Server only (generated at join) | Server only |
| `friendships/{pairId}` | Client create as `pending` (rules-limited), status transitions by member rules | Members |
| `users/{uid}/blocks/{targetUid}` (or `blocks/{uid}/blocked/{targetUid}` per spec) | Owner | Owner only |
| `reports/{reportId}` | Client create-only, enum reason, no free text | Admin claim only (queue worked via admin-desktop service account) |
| `leaderboards/{weekKey}_{league}` | Server (scheduled) | Signed-in opted-in users |
| `config/social` | Admin/server | All signed-in (kill switch + test allowlist) |

`pairId` is the sorted `${uidA}_${uidB}` so both sides address one document.
Friend cap: propose **500** (bounds leaderboard read cost; revisit with data).

### 3.3 XP engine (server)

Health XP reuses `xpPreview.js` formulas **exactly** (steps 1 XP/1k cap 20,
distance 1 XP/km cap 20, calories 1 XP/50 kcal cap 20, sleep-goal ±1h = 5 XP,
health daily cap 60) with one server-side adaptation: awards are **incremental**.
Each health sync writes new daily totals; the function computes the delta
against `xpHealthDaily/{date}` (`stepsAwardedTo`, `distanceAwardedTo`,
`xpBySection`) inside a transaction together with the ledger writes, so
replays and overlapping syncs award nothing twice. Manual fields are skipped
by the same `sources` stamps the client writes (server re-checks them; it
never trusts a client-computed XP number).

Workout XP is **not yet numerically specified** — proposal for decision (D2):
base 20 XP × completion ratio (logged duration ÷ target duration, clamped
0–1, rounded), 0 XP under 60s or ratio < 0.25, fragments <10s ignored per spec.
One ledger event per workout log ID (`workout:{logId}`), so queue retries and
mirror writes cannot double-award. Server validates shape/ranges only
(duration ≤ 4h, exercise count caps, timestamps not >10 min in future vs
server receipt time). Residual risk, documented honestly: a modified client
can fabricate plausible logs; daily caps + friends-only scope bound the damage
in v1. Combined daily cap across workout+health XP: propose **100** (D2).

Levels: propose `level = 1 + floor(sqrt(xpTotal / 100))` (slow-then-fast curve
flattening early grind). **Decision (D3).**

Streak: consecutive local days with ≥1 XP event; computed server-side from
ledger timestamps (local day from the log's own date fields, sanity-checked).

### 3.4 Leaderboards

- **Friends (v1 read model): query-on-read.** Rank page queries `profiles`
  for the user's accepted friends (Firestore `in` queries are capped at 30
  IDs — chunk and merge client-side), sorts by XP. Always fresh, no fan-out
  writes, deletion-safe (missing profile = row skipped). Revisit precomputed
  docs only if friend counts/read costs demand it.
- **Global: weekly leagues.** Scheduled function (weekly rollover) buckets
  opted-in users by prior-week XP percentile into leagues (e.g. Bronze →
  Diamond bands); `leaderboards/{weekKey}_{league}` stores `uid + weeklyXp`
  rows only, read joins `profiles` for display. No raw worldwide top-100.
  **Decision (D4): weekly leagues (recommended) vs all-time board.**

### 3.5 Functions list

1. `onWorkoutWrite` — award workout XP (idempotent per log ID), update totals.
2. `onHealthLogWrite` — incremental health XP award (transaction with tracker).
3. `joinLeaderboard` (callable) — claim handle + generate friend code +
   create profile projection in one transaction; validates age gate/opt-in.
4. `changeHandle` (callable) — rename with 30-day cooldown, reserved words.
5. `onFriendshipWrite` / scheduled sweep — maintain profile friend counts
   (or compute at read time; counts are display-only, read-time is fine for v1).
6. `weeklyLeagueRollover` (scheduled) — recompute global leagues, reset weekly XP.
7. `beforeUserDeleted`-style cleanup is **not** used; deletion stays the
   client walker (extended, §3.7) plus a scheduled orphan sweep for
   `profiles`/`handles` whose user doc is gone (belt and braces).

All functions check `config/social.enabled` (or allowlist uid) first and
no-op when off. Suspended users (`users/{uid}.status === 'suspended'`, set by
admin-desktop) accrue no XP and their profile projection is forced private.

### 3.6 Rules changes (deploy gated, §6)

- Field-level protection on `users/{uid}`: owner may write any field **except**
  `xpTotal`, `level`, `streakDays`, `health_metrics` server-managed mirrors,
  enforced with `diff().affectedKeys().hasOnly([...])` (pattern already used
  for `sharedWorkouts.importCount`). Care: existing client writes
  (`health_connected_at`, `leaderboard_opt_in`, profile fields) must stay in
  the allowlist — enumerated from current `updateUserData` call sites.
- `profiles/{uid}`: read signed-in; write deny (server only).
- `handles/`, `friendCodes/`, `xpEvents/`, `xpHealthDaily/`,
  `leaderboards/`: client write deny; reads per table above.
- `friendships/{pairId}`: create only by a member with `status='pending'`,
  `requester` = caller; update only by the non-requester member to
  `accepted`/`declined`, or either member to `removed`/`blocked`
  (block also creates the block doc in the same client batch).
- `blocks`: owner-only read/write under own uid.
- `reports/{id}`: create-only signed-in, `reporter == uid`, reason enum,
  `targetUid`/`targetKind` strings, size-capped; read admin-claim only.
- `config/social`: read signed-in, write admin-claim only.

Rules get **emulator unit tests** (`@firebase/rules-unit-testing`) before any
deploy — new dev dependency, called out at approval.

### 3.7 Inventory, deletion, export

- Add `xpEvents`, `xpHealthDaily` to `USER_DATA_COLLECTIONS` in the same
  change that first writes them (the inventory test enforces this).
- Deletion walker (`Profile.jsx`): after the subcollection walk, also delete
  `profiles/{uid}`, `handles/{handle}`, `friendCodes/{code}`,
  `friendships` where member (query by both fields), own `blocks`,
  and anonymize own reports (`reporter` → `deleted-user`, keep target/reason
  for moderation history). Global league rows age out at next rollover and
  are skipped at read time if the profile is gone; a daily sweep function
  removes `profiles`/`handles` orphans whose user doc no longer exists.
- Export: include ledger, friends, blocks, and own reports in the JSON
  export (extend `dataExport`/Profile export walker in the same change).

### 3.8 Moderation

- Report reasons (enum, no free text): `spam`, `harassment`, `impersonation`,
  `inappropriate_handle`, `inappropriate_avatar`, `other`.
- Queue lives in **admin-desktop** (existing Electron console + service
  account): Reports section — list, filter by status, view target profile,
  **suspend** (existing flow, also forces profile private server-side),
  dismiss, ban handle (release or tombstone the handle claim).
- Auto-hide: propose profile hidden after **3 distinct reporters** pending
  review (D5). Review SLA: **7 days** (D5) — stated in the privacy policy.
- Handles: 3–20 chars `[a-z0-9_]`, lowercased, reserved-word blocklist
  (admin/support/uttar/official/staff + profanity-lite list), change cooldown
  30 days, rate-limited via callable.

### 3.9 Client work

- `Ranks.jsx` becomes real: join flow (handle pick + availability check via
  callable dry-run/claim, friend code display/copy, visibility toggle),
  Friends tab (accepted list, pending accept/decline, add-by-code, remove,
  block/report per row), Global tab (current league card + weekly XP table).
  Blocked pairs never render (client-filtered from blocks; server league
  reads also exclude blocked pairs for the viewer where feasible).
- Profile: replace stale copy (“once native health sync ships” at
  `Ranks.jsx:114`, `Profile.jsx` health-source text at line 568), add
  leaderboard section (status, handle, friend code, leave leaderboard =
  opt-out deletes projection + code, keeps ledger private).
- Kill switch: read `config/social` on AppLayout mount + foreground; when
  off, Rank tab hidden (even if opted in) and Ranks route shows a neutral
  “temporarily unavailable” state. Workouts/logging/AI untouched.
- `xpPreview` remains for not-joined users; joined users see server totals.
  Preview note text updated only at launch, not before.
- No push notifications in v1; pending-request count badge on Rank tab only.

### 3.10 Track A testing

- Shared XP fixtures run against both web (`xpPreview`) and functions engine;
  parity test fails CI on drift.
- Emulator suites: rules unit tests (every allow/deny above), function tests
  (idempotent replay, delta awards across overlapping syncs, manual-field
  rejection, future-timestamp rejection, cap enforcement, suspended user).
- Abuse pass before closed testing: duplicate/replayed log writes, clock
  changes, forged log shapes, handle squatting/rename spam, block both
  directions, kill-switch-off writes.

## 4. Track B — Focus Mode V2 Android locking (1.5.0)

### 4.1 Approach (revised after API 36 device verification)

**Chosen:** custom Capacitor plugin `UttarFocusGuard` (Kotlin) =
Usage Access detection + `specialUse` foreground service + **full-screen
`TYPE_APPLICATION_OVERLAY` window**.

- Service polls `UsageStatsManager` events (~750 ms cadence, handler thread)
  for `ACTIVITY_RESUMED` of locked packages, with an interval-stats fallback
  so an app that was already in front when the session armed is still caught.
- On locked-app foreground: add a full-screen overlay (needs **Display over
  other apps** / `SYSTEM_ALERT_WINDOW`) with “Complete your activity in
  Uttar to unlock”, **Open focus check-in** (starts `MainActivity` with an
  extra that loads `/focus`, so it lands on the check-in page, not Home),
  and **Emergency unlock** (press-and-hold 10 s with countdown).
- **Why not an activity:** the original skeleton launched
  `FocusLockActivity`; on API 36 this is rejected with
  `BAL_BLOCK / Abort background activity starts` while the app is a
  foreground service with no visible activity — the locked app stayed fully
  usable. Overlays are the supported background surface and were verified.
  The activity, its theme and manifest entry were removed.
- Completion via existing V1 flow (camera rep counting) calls plugin
  `completeSession()` → session state clears, service stops, overlay is
  removed. The guard never re-locks after the session ended (fix verified:
  clearing `session_active` is what prevents the 60-minute unlock window
  from turning into a silent re-lock).
- **Explicitly rejected:** AccessibilityService interception — Play’s
  Accessibility API policy restricts it to genuine accessibility purposes;
  app-locking use risks rejection/removal.

Always allowed (never locked, hardcoded server-independent allowlist):
Uttar itself, default dialer + resolved dialer, in-call UI packages
(`com.android.incallui`, `com.google.android.incallui`, telecom, Google
Dialer), emergency app, Android SystemUI, current launcher/home, Settings
app (needed to revoke permissions). Call-state reads need
`READ_PHONE_STATE`, which this app deliberately does not hold, so the
allowlist — not telephony state — is the call-safety mechanism. Honest
limitation, stated in UI copy: this is a deterrent gate, not DRM —
notifications can still arrive and a determined user can clear the app
data; we do not claim otherwise.

### 4.2 Permissions & Play declarations

| Item | Handling |
| --- | --- |
| Usage Access (`PACKAGE_USAGE_STATS`) | Special-access Settings intent via plugin; in-app rationale screen first; status check before session start |
| Display over other apps (`SYSTEM_ALERT_WINDOW`) | Special-access Settings intent via plugin, requested second (after usage access); draws the full-screen gate because Android 10+ blocks background activity starts; revocable in Settings |
| Foreground service | `specialUse` type with Play Console declaration form (justification: user-initiated focus sessions blocking distracting apps at user request) — **approval gate C** before submission |
| Notifications (Android 13+) | Runtime request only if FGS notification needs it; session-start explanation |
| Battery optimization | Optional exemption prompt with rationale; never required to start a session |
| Data Safety | Usage/selected-apps data stays **on-device** (plugin prefs + localStorage); nothing uploaded, nothing in analytics. Declaration wording reviewed at gate C |
| Privacy policy | New Focus Locking section: what is processed on-device, emergency carve-outs, disable path |

Selected apps list + session state live only in on-device storage
(plugin SharedPreferences + existing `xfit_focus_mode_v1`). No Firestore, no
analytics events with package names (at most aggregate `focus_session_completed`
counts if added later — none in v1).

### 4.3 Client changes

- `FocusMode.jsx`: app-picker step (launchable user apps via plugin
  `listLaunchableApps()`, search + checkboxes, sensible preselect suggestions
  by category where the OS provides it), permission status cards with
  deep-link buttons, session controls (start/stop lock, unlock window,
  emergency-unlock explanation). Existing camera/manual completion unchanged;
  completion calls `completeSession()` when a lock session is active.
- Availability-gated copy: on web/iOS, page keeps honest V1 wording
  (“app locking on Android in 1.5.0” only once shipped; until then unchanged).

### 4.4 Testing matrix

Emulator API 36 verified 2026-12-12 (debug build, seeded session):
locked-app overlay raises; the overlay button started the app and removed
the overlay; Home → locked app re-raises; Settings and dialer (`tel:911`)
are never covered; returning from either re-raises; 13 s hold on the
emergency control ends the session, stops the service, removes the overlay,
and the app is no longer locked afterward. Back is consumed while the gate
is up; Home and the emergency hold remain the exits (both verified).
Still to do on the friend device: the button now targets `/focus` via a
`MainActivity` extra (verify with a signed-in account), the **in-call
screen** (the emulator's simulated call kept the clock in front, so the
in-call UI was not actually exercised), OEM battery behaviour after the
process is backgrounded, plus Android 13/14 spot-check (FGS type rules
differ pre-34). iOS V2 stays
deferred (Family Controls entitlement path already documented in
`ROADMAP.md`).

## 5. Track C — Insights upgrades (optional, same train if capacity)

- Stats range filter (All time / Today / This week / This month) on the Stats
  tab — client-only, uses existing aggregation.
- Body map — `muscleAggregation.js` exists; needs the anatomy SVG + range
  wiring. Recommend **after** social core, either late 1.4.0 or 1.4.1.
  **Decision (D7).**

## 6. Phases and approval gates

| Phase | Work | Approval needed before starting |
| --- | --- | --- |
| 0 | This plan; Privacy §5 correction (shipped with plan); debug-symbols build config in next AAB | Plan approval (D1–D7 choices) |
| 1 | Local code only: shared XP engine + parity fixtures, rules draft + emulator tests, Worker social endpoints, client Rank/Profile behind kill switch, inventory/deletion/export updates | — (repo code is safe) |
| 2 | Focus plugin + overlay gate, emulator-tested locally | — (repo code) |
| 3 | **Gate A:** deploy Worker + rules to prod project (kill switch **off**, test allowlist = internal uids only), verify no writes for non-allowlisted users | **Explicit deploy approval** |
| 4 | **Gate B:** build 1.4.0 (vc10) from `release/1.4.0` (social only; Focus plugin excluded), upload closed testing, internal + friend abuse test week | **Explicit upload approval** |
| 5 | Policy pack: Privacy social/Focus sections live, Play Data Safety + content-rating updates, FGS `specialUse` declaration (Focus) | **Explicit approval for console declarations** |
| 6 | **Gate C:** 1.5.0 (vc11) Focus V2 closed testing | **Explicit upload approval** |
| 7 | Production promotion of 1.4.0/1.5.0 when gate-1 date reached **or** vitals clean + recorded waiver | **Explicit promotion approval** |

Kill-switch staging (from `SOCIAL_READINESS.md` §7, kept): ship dark →
allowlisted internal accounts → closed testers opted-in → production staged
5–10% → widen after a clean week. Note the kill switch must be reachable in
under a minute by editing one Firestore doc.

## 7. Effort shape (solo dev, part-time pace)

| Work | Estimate |
| --- | --- |
| XP engine (workout + incremental health) + parity tests | 3–5 d |
| Functions + rules + emulator suites | 3–4 d |
| Handles/friend codes/friendships/blocks/reports + client Rank UI | 4–6 d |
| Inventory/deletion/export + admin-desktop Reports queue | 2–3 d |
| Kill switch + allowlist plumbing | 1 d |
| Focus plugin + lock activity + picker UI | 4–6 d |
| Play declarations + privacy/data-safety pack | 1–2 d |
| Closed-test cycles + fixes (each release) | 1–2 weeks elapsed |

## 8. Open decisions for approval

- **D1 Runtime:** Cloud Functions (recommended) vs Worker + Firestore REST.
- **D2 Workout XP:** formula + caps proposed in §3.3 (base 20 × ratio,
  combined daily cap 100). Alternative: flat per-workout XP.
- **D3 Level curve:** `1 + floor(sqrt(xp/100))` (recommended) vs linear 100 XP/level.
- **D4 Global scope:** weekly leagues (recommended) vs all-time board.
- **D5 Moderation:** auto-hide at 3 distinct reporters; 7-day review SLA.
- **D6 Focus unlock window:** 60 min default (0 = relock immediately).
- **D7 Scope:** Stats range filter in 1.4.0 yes/no; body map deferred.
- **D8 Release split:** 1.4.0 social / 1.5.0 Focus (recommended) vs combined 1.4.0.

## 9. Explicit non-goals

- No DMs, comments, photos, feeds, location, or health values visible to others.
- No one-way follows in v1 (mutual accept only). Friend groups and consistency challenges were added in 1.6.0/vc12 through server-written `groups`/`challenges` docs; progress check-ins stay owner-private.
- No AccessibilityService. No notification blocking claims.
- No iOS Focus locking in this plan (entitlement path later).
- No client-computed XP, ever. No AI writes to social/Focus data.
