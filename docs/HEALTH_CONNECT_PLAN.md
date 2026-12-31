# Health Connect plan — every Insights metric

**Status: plan only. No code, manifest, version bump, build, upload or Play change until approved.**

This is the work for **release 1.2.0** (`versionCode 6`) on Android. iOS/HealthKit is not in this
release. Read §1 first — it fixes the version-number confusion between the old "v5/v6" doc names and
the actual store version codes.

---

## 1. Release numbering (single source of truth)

The store sees `versionCode` and `versionName`. The old docs called the health release "v5" while
also planning it as `versionCode 5`, which collides with the 1.1.1 dialog fix. That is now resolved:
**versionCode is the only counter, and it never repeats.**

| Release | versionCode | versionName | Content | Status |
| --- | --- | --- | --- | --- |
| 1.1.0 | 4 | 1.1.0 | Current closed-test build. Delete/Export dialog opens behind the Profile sheet. | Published to closed testing |
| **1.1.1** | **5** | **1.1.1** | Dialog stacking fix only. Web assets = current `main`. No health permissions. | **Recommended next upload** |
| **1.2.0** | **6** | **1.2.0** | This document: Health Connect, all Insights metrics. | Plan |
| 1.3.0 | 7 | 1.3.0 | Social layer: real XP ledger, friends, leaderboards. | Plan (`docs/SOCIAL_READINESS.md`) |

Rules:

- One health release = one `versionCode`. Never reuse a code, never upload a health build as `5`.
- `package.json` version and `android/app/build.gradle` `versionName` move together.
- The website can ship fixes between app releases; the installed app only changes when a new AAB
  is built, reviewed and promoted.

---

## 2. Scope

### In

- Read **six** metrics from Health Connect, read-only, only after an explicit connect action:
  steps, distance, heart rate (latest sample), sleep duration, blood oxygen saturation, weight.
  Active calories are **not** synced in 1.2.0 — see §4.1.
- Per-metric permission state, so a user can allow steps and deny sleep.
- Write each synced value into the existing Insights document shape, tagged with its source.
- Local XP **preview** across four sections (steps, distance, active calories, sleep consistency).
  The calorie section contributes 0 until an active-calories source exists.
- Disconnect that removes only health-sourced values.
- Play Health apps declaration + Data safety update covering every declared type.

### Out

- **Resting heart rate** — Health Connect has a distinct record type, but this plugin exposes only
  `HEART_RATE`. `heart_rate_resting` stays manual. Do not derive it from the day's lowest sample and
  call it "resting"; that is a different measurement and would mislead users.
- **Sleep quality (1–5 stars)** — not a health-platform field. Stays manual.
- **Exercise sessions / workouts on Android** — `getWorkoutData()` is documented as iOS-only and
  rejects with `UNIMPLEMENTED` on Android. Not in 1.2.0.
- Any write to Health Connect (`WRITE_*`). Never.
- Background reads, WorkManager, periodic sync while the app is closed.
- Sleep staging (deep/REM/light) as a user-facing breakdown.
- HealthKit / Apple Health. iOS stays local-testing only.
- Server XP ledger, public ranks, social graph.

---

## 3. What Insights shows, and what can actually be filled

Sources of truth: `src/pages/HealthHub.jsx` metric cards, `healthLogs` document fields, `weightLogs`
collection.

| Insights card | Stored field | Health Connect variable | Grant group | Sync rule |
| --- | --- | --- | --- | --- |
| Steps | `steps` | `STEPS` | Fitness | Sum of all step records in the local day |
| Heart Rate | `heart_rate_current` | `HEART_RATE` | Health | Most recent sample in the local day |
| Heart Rate (subtitle) | `heart_rate_resting` | — | — | **Manual only** (see §2) |
| Sleep | `sleep_duration_hours` | `SLEEP` | Health | Sum of asleep time for sessions ending in the local day |
| Sleep (subtitle) | `sleep_quality` | — | — | **Manual only** |
| Cal Burned | `calories_burned` | `CALORIES_BURNED` | Fitness | **Not synced in 1.2.0**: the plugin reads total energy, not active calories (§4.1). Stays manual. |
| Blood Oxygen | `spo2` | `OXYGEN_SATURATION` | Health | Most recent reading in the local day, percent |
| Weight tab | `weightLogs/{date}` | `WEIGHT` | Profile | Latest weight record of the local day, stored in **kg** |
| *(new)* Distance | `distance_km` | `DISTANCE` | Fitness | Sum of distance records in the local day, km |

Distance is the one metric that is **not** on the Insights page today. It is included because it is
the cheapest additional XP section: it comes from the same "fitness" grant group as steps and
calories, needs no new permission family, and is a real-effort signal. 1.2.0 adds a Distance card to
the Overview row.

Result: **6 synced metrics, 3 that stay manual** (active calories, resting heart rate, sleep quality).

---

## 4. Plugin decision

Official Ionic plugin: **`@capacitor/health-fitness` 1.0.4** (published 2026-11-27, peer
`@capacitor/core >=8`).

Do **not** use 2.0.0 yet: it requires `@capacitor/core >=9`, and Capacitor 9 is not what the shell is
tested against. 1.0.4 is the last Cap-8-compatible release.

| Option | Version | Capacitor | Verdict |
| --- | --- | --- | --- |
| **A. `@capacitor/health-fitness`** | 1.0.4 | `>=8` | **Chosen.** Ionic-maintained, one API for Android now and iOS later, supports every in-scope metric |
| B. `@devmaxime/capacitor-health-connect` | 1.1.0 | `>=7` | Fallback only if the Cap 8 upgrade regresses the shell |
| C. In-repo Kotlin plugin | — | 7 or 8 | Rejected for 1.2.0: we would own six record types and their edge cases |

Upgrade set:
- `@capacitor/core`, `@capacitor/android`, `@capacitor/cli` → 8.x
- `@capacitor-firebase/authentication` → the 8.x line
- `@capacitor/health-fitness` → `1.0.4`
- Do not touch React/Vite/Firebase web SDK in the same change.

### The permission-bloat trap (read this before building)

The plugin ships a `capacitor:sync:after` hook that **edits `AndroidManifest.xml` on every
`npx cap sync`**. If `android/healthfitness.config.json` is missing, or has no `permissions` key, it
falls back to declaring **every** Health Connect permission — heart rate, blood pressure, blood
glucose, body temperature, everything. That would silently contradict the Play declaration and is an
automatic review problem.

Create `android/healthfitness.config.json` and commit it:

```json
{
  "permissions": {
    "STEPS": "Read",
    "DISTANCE": "Read",
    "HEART_RATE": "Read",
    "SLEEP": "Read",
    "OXYGEN_SATURATION": "Read",
    "WEIGHT": "Read"
  },
  "disableBackgroundJobs": true,
  "disableReadHealthDataHistory": true,
  "privacyPolicyUrl": "https://uttarfitness.pages.dev/privacy"
}
```

`disableBackgroundJobs: true` suppresses `READ_HEALTH_DATA_IN_BACKGROUND`, `POST_NOTIFICATIONS`,
`ACTIVITY_RECOGNITION`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_HEALTH`,
`HIGH_SAMPLING_RATE_SENSORS` and `SCHEDULE_EXACT_ALARM`. `disableReadHealthDataHistory: true`
suppresses `READ_HEALTH_DATA_HISTORY` (reading data older than 30 days before first grant). We use
neither feature.

**Guard test (required):** `src/lib/healthPermissions.test.mjs` reads
`android/app/src/main/AndroidManifest.xml` after sync and asserts the set of
`android.permission.health.*` entries is **exactly**:

```
READ_STEPS, READ_DISTANCE, READ_HEART_RATE,
READ_SLEEP, READ_OXYGEN_SATURATION, READ_WEIGHT
```

Any extra health permission fails the test. This is the only reliable way to catch the hook
re-declaring everything after a dependency bump.

### Runtime permission request

`requestHealthPermissions()` accepts `customPermissions`, a JSON array, so partial grants are
explicit and we never ask for a group:

```js
await HealthFitness.requestHealthPermissions({
  customPermissions: JSON.stringify([
    { Variable: 'STEPS', AccessType: 'READ' },
    { Variable: 'DISTANCE', AccessType: 'READ' },
    { Variable: 'HEART_RATE', AccessType: 'READ' },
    { Variable: 'SLEEP', AccessType: 'READ' },
    { Variable: 'OXYGEN_SATURATION', AccessType: 'READ' },
    { Variable: 'WEIGHT', AccessType: 'READ' },
  ]),
  allVariables: JSON.stringify({ IsActive: false, AccessType: 'READ' }),
  fitnessVariables: JSON.stringify({ IsActive: false, AccessType: 'READ' }),
  healthVariables: JSON.stringify({ IsActive: false, AccessType: 'READ' }),
  profileVariables: JSON.stringify({ IsActive: false, AccessType: 'READ' }),
});
```

The plugin rejects the request outright if a privacy policy URL is not supplied, so the URL must be
configured before the first call. Keep `https://uttarfitness.pages.dev/privacy`.

### 4.1 Active calories: not synced in 1.2.0 (decided 2026-12-11)

`@capacitor/health-fitness` 1.0.4 maps `CALORIES_BURNED` to `TotalCaloriesBurnedRecord`, which is
basal + active energy. Health Connect keeps active energy in a separate `ActiveCaloriesBurnedRecord`
that the plugin does not expose. Syncing total energy as "Cal Burned" would overstate effort and
contradict the app's own workout estimates, and giving XP for basal burn would be wrong.

Decision: keep the Cal Burned card **manual**, do not request the calories permission, and ship the
other six metrics. No `READ_TOTAL_CALORIES_BURNED` in the manifest, no calorie XP in the preview.
Revisit in 1.2.1 with a plugin that exposes active energy, or by contributing the mapping upstream.
This keeps the Play health declaration smaller and removes the only misleading metric.

---

## 5. Architecture

```
Profile "Health data" card (HealthConnectCard.jsx)
        │ tap Connect → rationale → per-type system grant
        ▼
src/lib/healthMetrics.js     metric table: variable, aggregation, field, clamp, unit
        │
src/lib/healthSync.js        pure orchestration: local-day window, throttle, merge,
        │                    manual-vs-source precedence, error classification
        │
src/lib/healthSyncRunner.js  Firestore reads/writes + native wiring: connect, sync,
        │                    disconnect cleanup
        ├── native ──► src/lib/nativeHealth.js ──► @capacitor/health-fitness
        │                                            └─ Android: Health Connect client
        └── web ─────► preference only, no reads (unchanged)
        ▼
users/{uid}/healthLogs/{yyyy-mm-dd}   +   users/{uid}/weightLogs/{yyyy-mm-dd}_hc
        │
src/lib/xpPreview.js          pure functions, local preview only
```

### New files

| File | Responsibility |
| --- | --- |
| `src/lib/healthMetrics.js` | Declarative table of the Insights metrics (calories kept disabled). No plugin import, no Firestore |
| `src/lib/nativeHealth.js` | Thin plugin wrapper: `isHealthConnectSupported()`, `requestHealthPermissions()`, `readMetric()`, `openHealthConnectSettings()`, `revokeHealthPermissions()`. Normalises plugin errors into `{ ok, reason }`. Never imports Firestore |
| `src/lib/healthSync.js` | Pure orchestration: day boundaries, plugin payload parsing, 15-minute throttle, payload shaping, manual precedence, error classification |
| `src/lib/healthSyncRunner.js` | Firestore + native wiring: load today's log, connect, sync, disconnect cleanup |
| `src/lib/healthSyncRunner.js` | Firestore + native wiring: load today's log, connect, sync, replace a manual entry, disconnect cleanup |
| `src/lib/healthSync.test.mjs` | Day boundaries, DST, throttle, partial grants, manual precedence, clamping, payload parsing |
| `src/lib/xpPreview.js` | Pure XP preview functions and caps |
| `src/lib/xpPreview.test.mjs` | Deterministic rounding, caps, source gating, manual = 0 |
| `src/lib/healthPermissions.test.mjs` | Manifest permission allowlist guard (see §4) |
| `src/components/health/HealthConnectCard.jsx` | Connect/disconnect UI, per-metric state list, rationale copy |

### Changed files

| File | Change |
| --- | --- |
| `src/pages/Profile.jsx` | Health data card shows real connect state on native; web keeps "preference only" wording |
| `src/pages/HealthHub.jsx` | Source badge per metric (`Health Connect` / `Manual`), "Sync now", new Distance card |
| `src/lib/healthConnect.js` | Source descriptions updated to the full list (only when the 1.2.0 build is being prepared — see §12) |
| `android/app/src/main/AndroidManifest.xml` | Generated by the plugin hook; verified by the guard test |
| `android/healthfitness.config.json` | New, committed, the permission allowlist |
| `android/app/src/main/java/com/uttar/fitness/HealthRationaleActivity.java` | Rationale screen, privacy link, cold-start safe |

Keep `src/lib/healthConnect.js` as the user-facing source list; the metric table is separate and
lives in `healthMetrics.js`.

---

## 6. Data contract

Never store raw samples, per-minute buckets, HK/Health Connect identifiers, or device names. One
value per metric per day.

### `users/{uid}/healthLogs/{yyyy-mm-dd}`

| Field | Type | Range | Notes |
| --- | --- | --- | --- |
| `steps` | number | 0–200,000 | Existing field |
| `calories_burned` | number | 0–10,000 | **Active** calories, kcal |
| `distance_km` | number | 0–500 | New field |
| `heart_rate_current` | number | 30–250 | Latest sample, bpm |
| `sleep_duration_hours` | number | 0–24 | Sum of asleep time |
| `spo2` | number | 50–100 | Percent |
| `heart_rate_resting` | number | 30–200 | Manual only |
| `sleep_quality` | number | 1–5 | Manual only |
| `sources` | map | — | `{ steps: 'health_connect', calories_burned: 'health_connect', … }` |
| `health_synced_at` | timestamp | — | Server timestamp of the last successful sync |
| `date` | string | — | Existing field |

Legacy: documents may have `steps_source: 'health_connect' \| 'manual'` from earlier groundwork.
Read it as a fallback for the `steps` entry in `sources`; write only `sources` going forward.

Precedence per metric, independently:

- If `sources[metric] === 'manual'`, the sync never overwrites it. Show a one-tap choice
  ("Use Health Connect for this?") and only replace on confirmation.
- If `sources[metric]` is absent or `health_connect`, the sync may write.
- A manual save after a sync sets `sources[metric] = 'manual'` and freezes that metric for the day.
- Metrics the user denied are simply not written; their existing manual values are untouched.

This means a user can have steps from Health Connect, a hand-logged sleep quality, and no heart rate
in the same document, with no ambiguity.

### `users/{uid}/weightLogs/{yyyy-mm-dd}_hc`

| Field | Type | Notes |
| --- | --- | --- |
| `value` | number | **Kilograms**, canonical |
| `unit` | `'kg'` | Canonical storage; the UI converts to lb when the user's unit is miles/lb |
| `source` | `'health_connect'` | Distinguishes it from manual entries |
| `date` | string | Local day |

Deterministic document id (`{date}_hc`) makes the write idempotent. Manual weight entries keep their
existing random ids and no `source` field. The Weight chart renders both; the diff calculation must
exclude health-sourced docs from manual-only streaks.

### `users/{uid}`

| Field | Type | Notes |
| --- | --- | --- |
| `health_sources` | `string[]` | Existing. Add only after a successful grant |
| `health_metrics` | `map` | `{ steps: 'granted', sleep: 'denied', … }` — per-type state |
| `health_connected_at` | timestamp | First successful grant |
| `health_last_sync_at` | timestamp | Each successful sync |
| `health_sync_platform` | `'android'` | No device id, no model |

---

## 7. Permission and UX flow

Per-metric state, not one global boolean:
`unsupported` → `not_installed` → `not_requested` → `granted` → `denied` → `revoked`.

1. **Entry point:** Profile → Health data → Google Health → Connect.
2. **Rationale screen first**, listing every metric and why, with the privacy policy link. Never show
   the system sheet before this.
3. **System grant.** Request the six enabled metrics with `customPermissions`. The user may allow some and deny
   others.
4. **Partial grant is normal.** Show each metric as connected or not. XP counts only granted,
   health-sourced metrics.
5. **Full denial.** Keep `not_requested`, neutral copy, no auto re-prompt. One manual retry allowed,
   then deep-link to Health Connect settings via `openHealthConnect()`.
6. **Revoked in system settings.** Next foreground sync fails for that metric only; flip it to
   `revoked`, keep the last value but label it stale, offer Reconnect.
7. **Disconnect in app.** Stop syncing, remove `health_metrics`, then delete health-sourced values
   for every metric in the last 30 days (`sources[metric] === 'health_connect'`), delete
   `weightLogs` docs with `source === 'health_connect'` in the last 30 days, and call
   `disconnectFromHealthConnect()` to revoke the app's platform access (a second revoke in
   Health Connect settings is redundant). Manual values are kept.
8. **Android 13 and below.** `not_installed` with a Play Store link to Health Connect.

Rules:
- No permission request at launch, onboarding, or first sign-in.
- No request from the Rank tab.
- Foreground only: on explicit tap, on returning to the app, at most once per 15 minutes.
- Never read when signed out.

---

## 8. Sync algorithm

```
syncHealth({ reason })                  // 'manual' | 'foreground'
  if !native || no granted metrics || throttled(reason) -> no-op
  start = localMidnight(now)
  end   = now
  for each metric in granted metrics:
     if sources[field] === 'manual' && reason === 'foreground' -> skip (offer choice)
     value = readMetric(metric, start, end)      // see §3 aggregation
     if value is null or out of range -> skip
     payload[field] = value
     payload.sources[field] = 'health_connect'
  write healthLogs/{localDate} merge + health_synced_at
  write weightLogs/{date}_hc if weight granted
  updateUserData({ health_last_sync_at })
```

- **Day boundary:** calendar arithmetic from the device timezone at sync time, never `now - 24h`.
  Covered by DST tests.
- **Sleep:** a session counts for the day its **end** falls in. A session 23:40 → 07:10 counts for
  the day it ended.
- **Calories:** active only. Total calories would double count basal burn and fight the app's own
  workout estimates.
- **Heart rate / SpO2:** latest sample in the window; if none today, leave the field untouched rather
  than writing 0.
- **Weight:** latest record today. If the user's stored unit is lb, still store kg and convert for
  display. Never store the converted number.
- **Idempotence:** the whole write is a merge keyed by date. Re-running it changes nothing except
  timestamps.
- **Offline:** plugin read succeeds, Firestore queues the write. Do not set `health_last_sync_at`
  until the write resolves.
- **Clamps:** reject out-of-range values (§6 table) instead of writing them.
- **Throttle:** in-memory `lastSyncAt` plus a persisted value; manual "Sync now" bypasses the
  throttle, not the permission checks.

---

## 9. XP preview

Local only in 1.2.0. No `xpEvents`, no rules change, no leaderboard. The point is to prove the
formula before 1.3.0's server ledger recomputes it.

| Section | Input | Formula | Daily cap | Eligible |
| --- | --- | --- | --- | --- |
| Steps | `steps` | `floor(steps / 1000)` | 20 | `sources.steps === 'health_connect'` |
| Distance | `distance_km` | `floor(distance_km)` | 20 | health-sourced |
| Active calories | `calories_burned` | `floor(calories_burned / 50)` | 20 | health-sourced |
| Sleep consistency | `sleep_duration_hours` | `5` if within ±1 h of the sleep goal, else `0` | 5 | health-sourced |

Total cap: **60 XP/day**. All integers, all deterministic, no floating-point accumulation.
In 1.2.0 the Active calories row always computes 0 because no active-calorie source is synced
(§4.1); the effective ceiling is 45 from steps, distance and sleep.

Permanent rules:
- Manual entries earn **zero** XP, in every section, with no exception.
- Heart rate, resting heart rate, SpO2 and weight **never** earn XP. They are biometrics, not effort,
  and weight-based rewards are actively harmful.
- The preview must be a pure function in `src/lib/xpPreview.js` with tests, so 1.3.0's server can
  reuse the exact logic.

UI wording must not promise awards: "Preview — XP is not saved until the leaderboard opens in
1.3.0."

---

## 10. AI boundaries

Unchanged and strict:

- The AI receives at most a **coarse activity bucket** (`0`, `1–4999`, `5000–9999`, `10000+`), never
  an exact count.
- No heart rate, SpO2, weight, or sleep numbers. No per-day history. No raw values.
- No AI writes to health documents. Suggestions remain read-only until the user acts.
- `src/lib/aiInsights.js` and the usage-analytics guards stay as they are.

## 11. Analytics

Reuse `health_permission_prompted|granted|denied` with `provider: 'google'` and add a `metric` key
from the allowlist. Add `health_sync_completed` with `provider` and a coarse bucket only. Never log
a metric value, a device id, or a timestamp finer than the day.

---

## 12. Play Console updates (after approval, before upload)

1. **Health apps declaration:** "Uses Health Connect" = **Yes**. Data types =
   **Steps, Heart rate, Sleep, Oxygen saturation, Weight, Distance**, all **read only**. Use case:
   Fitness and coaching. Use the justification in `docs/HEALTH_APPS_DECLARATION.md` §4.
2. **Data safety:** every type is *collected* (stored in Firestore), *not shared*, encrypted in
   transit, deletable in-app. Update `docs/PLAY_DATA_SAFETY_DRAFT.md` first.
3. **App access:** reviewer account unchanged; note that health sync is optional and not needed to
   reach the app.
4. **Review notes:** the rationale screen appears before the system dialog, the user may decline any
   individual type, and the app never writes to Health Connect.
5. **Screenshots:** rationale screen, per-metric connected state, Insights with source badges.
6. Only after the declaration is **Actioned**: upload the AAB to closed testing.

### Review risk, stated plainly

Six data types is materially more scrutiny than six separate small releases would get, and one
rejection delays the whole release. The mitigation is coherence: every type is visible on the
Insights screen, the rationale screen explains each one, partial grants are supported, and the app
never writes. If the reviewer pushes back, the fallback is to ship the activity set (steps and
distance) first and biometrics in 1.2.1 — same code, gated permission list.

---

## 13. Test matrix

| Case | Expected |
| --- | --- |
| Android 14+, Health Connect built in | Rationale → per-type grant → all six written, badges shown |
| Android 13 + Health Connect from Play | Same, after install prompt resolves |
| Android 13 without Health Connect | `not_installed`, Play link, no crash |
| All six granted | Six values written, `sources` map complete |
| Steps allowed, sleep denied | Steps written; sleep untouched; XP excludes sleep |
| All denied | No reads, neutral copy, no auto re-prompt |
| Revoked for one metric in settings | Only that metric flips to `revoked`, stale label, others keep syncing |
| Manual steps already saved today | Choice dialog; no silent overwrite |
| Manual sleep quality + synced duration | Quality kept, duration synced, both readable |
| Weight in lb, source in kg | Stored kg, displayed lb, no unit drift |
| Two syncs within 15 min | Second skipped; "Sync now" still works |
| Timezone change mid-day | Today recomputed; no past rewrite |
| DST transition day | `localMidnight` correct |
| Sleep session crossing midnight | Counted for the end day only, once |
| No heart-rate sample today | Field untouched, never 0 |
| Out-of-range reading (SpO2 12%) | Rejected, not written |
| Offline sync | Read ok, write retries, no duplicates |
| Disconnect | Health-sourced fields and `_hc` weight docs gone for 30 days; manual values kept |
| Account deletion | All health docs removed by the existing deletion path |
| Manifest after `cap:sync` | Exactly six health permissions (guard test) |
| Web build (no native) | Preference-only, unchanged copy, no errors |
| 1.1.1 → 1.2.0 upgrade | No data loss; 1.1.1 docs read normally |

---

## 14. Release sequence

1. Ship **1.1.1** (versionCode 5) first. Health Connect must not ride in the dialog fix.
2. Branch `release/1.2.0-health` from `main` after 1.1.1 is live.
3. Capacitor 8 upgrade + plugin 1.0.4; verify Google sign-in, deep links, assets, full smoke test.
4. Commit `android/healthfitness.config.json` **before** the first sync; add the manifest guard test.
5. Implement metrics, sync, UI, tests. `npm run lint`, `npm test`, `npm run build`.
6. Local debug APK → run the matrix on a physical Android 14 device and an Android 13 emulator.
7. Update Play declarations with approval. Wait for **Actioned**.
8. Bump `versionCode 6` / `1.2.0`, `npm run cap:sync`, signed AAB, record SHA-256.
9. Closed testing only. Soak 3–5 days on the permission and disconnect flows.
10. Promote only with explicit approval; keep the 1.1.1 AAB and SHA-256 for rollback.

Rollback: halt the rollout, restore 1.1.1. It has no health permissions, so a downgrade cannot leave
an orphaned grant.

---

## 15. Effort

| Work | Estimate |
| --- | --- |
| Capacitor 8 upgrade + shell retest | 1–1.5 days |
| Metric table + plugin wrapper + sync module + tests | 2 days |
| XP preview + tests | 0.5 day |
| Profile/HealthHub UI, per-metric states, Distance card | 1 day |
| Native rationale activity + manifest guard | 0.5 day |
| Play declaration + data safety | 1 day (review time excluded) |
| Device/emulator matrix | 1 day |
| Closed-test soak | 3–5 days |

---

## 16. Open decisions

1. **Biometrics in the first upload:** resolved — six types (calories omitted, §4.1). If the reviewer
   pushes back, activity set first, biometrics in 1.2.1. Keep the fallback gated, not rebuilt.
2. **Backfill:** today-only (recommended) vs. last 7 days on first connect. Backfill adds review and
   privacy questions for little product value.
3. **Weight sync:** write `_hc` docs into `weightLogs` (recommended) vs. a separate
   `healthWeightLogs` collection. Separate is cleaner but doubles the chart merge work.
4. **Distance card:** add to Insights Overview in 1.2.0 (recommended) vs. wait.
5. **iOS HealthKit:** after 1.2.0 ships and is stable; needs Apple Developer Program and entitlements.
