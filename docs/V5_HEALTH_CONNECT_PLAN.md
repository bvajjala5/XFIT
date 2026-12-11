# v5 — Health Connect (steps only) implementation plan

**Status: plan only. No code, manifest, version bump, build, upload or Play change until approved.**

Target: `versionCode 5`, `versionName "1.2.0"`, package `com.uttar.fitness`.
Scope: Android steps read-only through Health Connect. iOS/HealthKit is **not** in v5.
Baseline to protect: v4 (`versionCode 4`, `1.1.0`) stays the installable fallback.

---

## 1. Scope

### In

- Read **today's step total** from Health Connect, only after an explicit user action.
- One new native permission: `android.permission.health.READ_STEPS`, read-only.
- Persist the daily aggregate to the existing `users/{uid}/healthLogs/{yyyy-mm-dd}` document.
- Mark that aggregate as health-source data so XP logic can tell it apart from manual entry.
- Disconnect flow, permission-denied flow, and "Health Connect not installed" flow.
- Play Health apps declaration + Data safety update for the new data type.

### Out

- Heart rate, sleep, weight, calories, distance, exercise sessions — **not requested**.
- Writes to Health Connect (`WRITE_*`) — never.
- Background reads, WorkManager, periodic sync while the app is closed.
- Leaderboard, public ranks, social graph, real XP backend work.
- HealthKit / Apple Health. iOS stays local-testing only.
- Any AI prompt change that includes step numbers.

---

## 2. Plugin decision

The app is on Capacitor 7.6.10 with only `@capacitor-firebase/authentication` as a native plugin — a small surface, which makes an upgrade cheap to validate.

| Option | Version | Capacitor | Pros | Cons |
| --- | --- | --- | --- | --- |
| **A. Official `@capacitor/health-fitness`** | 1.0.4 (2.0.0 needs Cap 9) | `>=8` | Ionic-maintained, Android + iOS in one API, Play-review credibility, survives long term | Requires **Capacitor 8 upgrade** + native shell retest |
| B. `@devmaxime/capacitor-health-connect` | 1.1.0 | `>=7` | No upgrade; steps API is enough | Single maintainer, last published Oct 2025, Android only |
| C. In-repo Kotlin plugin | — | 7 or 8 | ~200 lines, only steps, no supply chain, exact permission/rationale control | We own the native code and the Health Connect edge cases |

### Recommendation

**Option A, on a branch, after v4 reaches production.** Upgrading Capacitor is one major version with one native plugin to re-verify (Google sign-in). The official plugin removes the long-term maintenance risk and gives a HealthKit path for iOS later without a second integration.

**Fallback:** if the Capacitor 8 upgrade causes shell regressions (sign-in, deep links, asset generation), stop and use **Option B** for v5. Do not mix upgrade work into the v4 production branch.

Upgrade set:
- `@capacitor/core`, `@capacitor/android`, `@capacitor/cli` → 8.x
- `@capacitor-firebase/authentication` → 8.7.x (published Dec 2026, peer Cap 8)
- `@capacitor/health-fitness` → 1.0.4
- Do not touch React/Vite/Firebase web SDK in the same change.

---

## 3. Architecture

```
Profile "Health data" card
        │  tap Connect
        ▼
src/lib/healthSync.js        (orchestration, day boundary, throttling, dedupe)
        │  isNative ? 
        ├── native ──► src/lib/nativeHealth.js ──► @capacitor/health-fitness
        │                                            └─ Android: Health Connect client
        └── web ─────► preference only, no read (current behaviour)
        ▼
Firestore users/{uid}/healthLogs/{yyyy-mm-dd}
        │
        └── XP eligibility check reads steps_source === 'health_connect'
```

### New files

| File | Responsibility |
| --- | --- |
| `src/lib/nativeHealth.js` | Thin plugin wrapper. `isAvailable()`, `requestSteps()`, `readStepsBetween(start, end)`, `openSettings()`, `revoke()`. Normalises plugin errors into `{ ok, reason }`. Never imports Firestore. |
| `src/lib/healthSync.js` | Sync orchestration: local-day window, 15-minute throttle, permission state machine, write payload, disconnect cleanup. Pure functions separated for tests. |
| `src/lib/healthSync.test.mjs` | Unit tests: day boundaries, DST, throttle, dedupe, manual-vs-source precedence, disconnect. |
| `src/components/health/HealthConnectCard.jsx` | The connect/disconnect UI with the rationale copy from `docs/HEALTH_APPS_DECLARATION.md`. |

### Changed files

| File | Change |
| --- | --- |
| `src/pages/Profile.jsx` | Health data card stops being a toggle; native shows real connect state. Web keeps "preference only" wording. |
| `src/pages/HealthHub.jsx` | Steps metric shows source badge (`Health Connect` vs `Manual`) and a "Sync now" action on native. |
| `src/pages/Home.jsx` / `GoalsTrackerButton.jsx` | No new writes. Read-only use of the synced field so the goal tracker stays consistent. |
| `src/pages/Ranks.jsx` | Copy only: "Step XP uses your connected health source; available once v5 sync is live." No data writes. |
| `android/app/src/main/AndroidManifest.xml` | Permission + `<queries>` + rationale activity (snippets in §7). |
| `android/app/src/main/java/com/uttar/fitness/HealthRationaleActivity.java` | Hosts the rationale screen, opens the privacy policy, returns to the app. |

Keep the existing `src/lib/healthConnect.js` source definitions; v5 does not change the user-facing list of sources.

---

## 4. Data contract

Never store raw samples, per-minute buckets, or timestamps from Health Connect. One number per day.

### `users/{uid}/healthLogs/{yyyy-mm-dd}`

| Field | Type | Notes |
| --- | --- | --- |
| `steps` | number | Aggregate for the local day, `0…200000` clamp |
| `steps_source` | `'health_connect'` \| `'manual'` | Absent on legacy docs → treated as manual |
| `steps_synced_at` | Timestamp | Server timestamp of the last sync that wrote this doc |
| `date` | string | Existing field, unchanged |

Rules:
- Health sync **overwrites** `steps` only when `steps_source` is absent/manual **or** the current source is `health_connect`. It never overwrites a manual value silently: if a manual value exists for today, show a one-time choice ("Use Health Connect steps for today?") and only then replace.
- A manual save after a health sync sets `steps_source: 'manual'` and stops automatic overwrite for that day.
- No backfill beyond today in v5. Yesterday is written only if the sync happens after midnight and the previous day was already health-sourced.

### `users/{uid}`

| Field | Type | Notes |
| --- | --- | --- |
| `health_sources` | `string[]` | Already exists. v5 adds only after a successful permission grant, not on tap. |
| `health_connected_at` | Timestamp | Set on first successful grant |
| `health_last_sync_at` | Timestamp | Updated on each successful sync |
| `health_sync_platform` | `'android'` | No device IDs, no model names |

Removing a source from `health_sources` on disconnect is required. Deleting the account already removes `healthLogs` through the existing deletion path — verify it covers the new fields (it should, they live in the same documents).

---

## 5. Permission and UX flow

States: `unsupported` → `not_installed` → `not_requested` → `granted` → `revoked`.

1. **Entry point.** Profile → Health data → Google Health row → "Connect".
2. **Rationale screen first.** Full-screen, uses the approved copy, privacy-policy link, "Not now" and "Continue". Never show the system permission dialog before this.
3. **System dialog.** Request only `READ_STEPS`.
4. **Granted.** Immediately read today, write the doc, show "Connected · synced just now".
5. **Denied.** Keep `not_requested`, show neutral copy, never re-prompt automatically. A second tap may re-request once; after that, deep-link to Health Connect settings.
6. **Revoked in system settings.** On next foreground sync, `readStepsBetween` throws; flip to `revoked`, clear the "connected" badge, keep the last synced number but label it stale, and offer "Reconnect".
7. **Disconnect in app.** Stop syncing, remove `health_sources`, delete `steps`/`steps_source`/`steps_synced_at` from health-sourced days in the last 30 days, then inform the user that revocation in Health Connect settings is separate.
8. **Android 13 and below.** `not_installed` state with a Play Store link to Health Connect. The Connect button is disabled with the reason shown.

Rules:
- No permission request at app launch, onboarding, or first sign-in.
- No permission request from the Rank tab.
- Foreground only: sync on explicit tap, on returning to the app (`visibilitychange` → visible on native), and at most once per 15 minutes automatically.
- Never read when the user is not signed in.

---

## 6. Sync algorithm

```
syncSteps({ reason })   // 'manual' | 'foreground'
  if !native || !granted || throttled(reason) -> no-op
  start = localMidnight(now)          // device timezone
  end   = now
  total = aggregate(StepsRecord, start, end)
  doc   = healthLogs/{localDate(now)}
  if doc.steps_source === 'manual' && reason === 'foreground' -> show choice, stop
  write { steps: clamp(total), steps_source: 'health_connect',
          steps_synced_at: serverTimestamp(), date }
  updateUserData({ health_last_sync_at: serverTimestamp() })
```

- **Timezone:** compute midnight from the device timezone at sync time. If the timezone changes, the next sync rewrites today's doc for the new local day; do not rewrite past days.
- **DST:** `localMidnight` must use calendar arithmetic, not `now - 24h`. Covered by tests.
- **Double counting:** Health Connect aggregates across apps using its data-origin priority. Use the default aggregate. Do not sum per-app records manually.
- **Clamp:** reject negative values and values above 200,000.
- **Offline:** plugin read succeeds, Firestore write queues. Do not mark `health_last_sync_at` until the write resolves; if the write fails, retry on the next sync with the same total (idempotent).
- **Throttle:** in-memory `lastSyncAt` + persisted preference; foreground sync skipped under 15 minutes. Manual "Sync now" bypasses the throttle but not the permission checks.

---

## 7. Android changes (exact)

`AndroidManifest.xml`:

```xml
<uses-permission android:name="android.permission.health.READ_STEPS" />

<queries>
  <package android:name="com.google.android.apps.healthdata" />
</queries>
```

Rationale activity, exported, with both intent filters:

```xml
<activity
    android:name=".HealthRationaleActivity"
    android:exported="true"
    android:theme="@style/AppTheme.NoActionBarLaunch">
  <intent-filter>
    <action android:name="androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE" />
  </intent-filter>
  <intent-filter>
    <action android:name="android.intent.action.VIEW_PERMISSION_USAGE" />
    <category android:name="android.intent.category.HEALTH_PERMISSIONS" />
  </intent-filter>
</activity>
```

- Do **not** add `WRITE_STEPS`, `READ_HEART_RATE`, `READ_SLEEP`, `READ_ACTIVE_CALORIES_BURNED`, or any other health permission.
- Keep exactly one health permission so the manifest and the Play declaration cannot drift.
- `HealthRationaleActivity` must never crash when launched cold from Health Connect; it renders a minimal native screen if the web app is not running.
- `targetSdk 36` is already correct for Health Connect.

---

## 8. XP and AI boundaries

- **XP eligibility:** `steps_source === 'health_connect'` **and** a permission grant for the current install. Manual `steps` is never eligible, no exceptions. v5 keeps this local (Rank preview only); no server XP ledger, no `xpEvents` collection, no rules change.
- The XP formula is not finalised here. Whatever formula v5 previews must be a pure function in `src/lib/` with tests, so the v6 server can recompute it from the same inputs.
- **AI:** no step numbers, no raw health values, no per-day history. At most a coarse activity bucket already produced elsewhere. The existing guardrails in `src/lib/aiInsights.js` and `src/lib/usageAnalytics.js` stay unchanged.
- **Analytics:** reuse `health_permission_prompted|granted|denied` with `provider: 'google'`. Add `health_sync_completed` with `provider` and a coarse bucket (`0`, `1-4999`, `5000-9999`, `10000+`) only. Never log the exact count.

---

## 9. Play Console updates (before upload, after approval)

1. **Health apps declaration:** change "uses Health Connect" to **Yes**; data types = **Steps, read only**; no write access; use case Fitness and coaching. Use the justification text in `docs/HEALTH_APPS_DECLARATION.md` §4.
2. **Data safety:** steps are now collected (stored in Firestore) but not shared; encrypted in transit; deletion available in-app and on request. Update `docs/PLAY_DATA_SAFETY_DRAFT.md` first, then the form.
3. **App access:** reviewer account still valid; add a note that health sync is optional and not needed to reach the app.
4. **Review notes:** explain the rationale screen appears before the system dialog and that no other health type is requested.
5. **Screenshots:** include the rationale screen and the connected state.
6. Only after the declaration is actioned: upload the AAB to **closed testing**.

---

## 10. Test matrix

| Case | Expected |
| --- | --- |
| Android 14+, Health Connect built in | Rationale → dialog → today's steps written, source badge shown |
| Android 13 with Health Connect from Play | Same, after install prompt resolves |
| Android 13 without Health Connect | `not_installed` state, Play link, no crash |
| Permission denied | No read, neutral copy, no auto re-prompt |
| Permission revoked in system settings | Next sync flips to `revoked`, stale label, reconnect works |
| Manual steps already saved today | Choice dialog; no silent overwrite |
| Sync twice within 15 min (foreground) | Second skipped; manual "Sync now" still works |
| Timezone change mid-day | Today recomputed for the new local day; no past rewrite |
| DST transition day | `localMidnight` correct; unit test covers |
| Offline sync | Plugin read ok, write retries later, no duplicate increment |
| Sign out / sign in as another user | No cross-account writes; throttle resets |
| Disconnect | Stops syncing, deletes health-sourced step fields, `health_sources` empty |
| Account deletion | All health docs removed by existing deletion path |
| Web build (no native) | Preference-only behaviour, unchanged copy, no errors |
| v4 → v5 upgrade on same device | No data loss; v4 docs read normally |

---

## 11. Release sequence

1. Branch `release/v5-health` from `main` after v4 is live in production.
2. Capacitor 8 upgrade + plugin, verify Google sign-in, deep links, assets, and a full smoke test.
3. Implement sync, UI, tests. `npm run lint`, `npm test`, `npm run build`.
4. Add manifest permission + rationale activity. Build a **local debug** APK and test the matrix above on a physical Android 14 device and an Android 13 emulator.
5. Update Play declarations with approval. Wait for actioned status.
6. Bump `versionCode 5` / `1.2.0`, `npm run cap:sync`, signed AAB, record SHA-256.
7. Closed testing only. 3–5 days of tester feedback on the permission flow.
8. Promote only with explicit approval. Keep v4 AAB and SHA-256 for rollback.

Rollback: halt the rollout, restore v4. Health permission revocation is user-side; the v4 build has no health permission, so a downgrade cannot leave a permission stuck.

---

## 12. Effort

| Work | Estimate |
| --- | --- |
| Capacitor 8 upgrade + shell retest | 0.5–1 day |
| Plugin wrapper + sync module + tests | 1 day |
| Profile/HealthHub UI + states | 0.5 day |
| Native rationale activity | 0.5 day |
| Play declarations + data safety | 0.5 day |
| Device/emulator test matrix | 0.5–1 day |
| Closed test soak | 3–5 days |

---

## 13. Open decisions

1. **Plugin path:** Capacitor 8 + official plugin (recommended) vs. community plugin on Cap 7 vs. in-repo Kotlin plugin.
2. **Backfill:** today-only (recommended) vs. last 7 days on first connect. Backfill raises review and privacy questions for little product value.
3. **XP preview in v5:** keep it local-only (recommended, matches the checklist) vs. start the server XP ledger now.
4. **Manual-step conflict:** ask before replacing (recommended) vs. health source always wins.
5. **Android-only v5:** confirm iOS HealthKit waits for v5.1 or later.
