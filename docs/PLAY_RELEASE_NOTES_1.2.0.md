# 1.2.0 Play copy — release notes and listing text

Paste-ready drafts for `versionCode 6` / `1.2.0` (Health Connect).

**Status 2026-12-12:** production access is approved; the Health apps declaration covers the six
read-only types; Data safety already declares Health info as collected, optional and not shared;
`versionCode 6` / `1.2.0` is committed; the signed AAB was uploaded to closed testing as
"Closed test 1.2.0 (Health Connect)" with the "What's new" copy below and submitted for review.
Do **not** promote to production without explicit approval.

Example data in these drafts is illustrative; keep claims limited to the six synced types (steps,
distance, heart rate, sleep, blood oxygen, weight). Active calories, resting heart rate and sleep
quality stay manual.

## 1. Play Console "What's new" (max 500 characters)

> Connect Google Health to sync steps, distance, heart rate, sleep, blood oxygen and weight from
> Health Connect. Opt-in, read-only, and per metric: allow only what you want. Insights now shows
> whether each number came from Health Connect or a manual entry, and you can replace a manual entry
> with your Health Connect reading in one tap. Active calories, resting heart rate and sleep quality
> stay manual for now.

## 2. Tester message (closed testing update)

> Health Connect is here in 1.2.0. Open Profile → Google Health to connect, approve any metrics you
> want, then tap Sync now. Insights will show where each number came from, and anything you entered
> by hand stays yours until you choose to replace it. Nothing is read in the background, and the app
> only ever reads — it never writes to Health Connect. If you hit a permission prompt you don't
> understand, send a screenshot before changing anything.

## 3. Store listing — optional health update

### Short description (max 80 characters)

> AI fitness coach with workouts, plans, nutrition and opt-in Google Health sync.

### Full description insert (new section, max 4,000 characters total)

> **Your health data, on your terms**
>
> Connect Google Health (Health Connect) to bring steps, distance, heart rate, sleep, blood oxygen
> and weight into your Insights. Access is opt-in, read-only and granted per metric, and you can
> revoke it at any time. Uttar never writes to Health Connect and never reads in the background.
> Manual entries stay manual until you choose to replace them, and active calories, resting heart
> rate and sleep quality are not synced yet.
>
> • See which metrics came from Health Connect and which you logged yourself
> • Replace a manual entry with its Health Connect reading in one tap
> • Disconnect any time: access is revoked and synced health values from the last 30 days are
> removed — your own entries stay
> • Uttar AI only receives coarse summaries, never raw health values

## 4. Copy guardrails

- Do not claim calorie sync, active-calorie XP, automatic AI writes, or background health reads.
- Do not imply a paywall, subscription, ads or IAP — Uttar AI stays free.
- Do not mention XP/leaderboard writes: 1.2.0 ships the XP preview only (no `xpEvents`).
- Keep titles and the app name unchanged: **Uttar Fitness** / **Direct Your Greatness, Live Uttar**.
- Support contact in the listing stays `bhanu.charan.vajjala@gmail.com`.

## 5. Publish preconditions

1. Production access approved.
2. Health apps declaration updated to the six read-only types (`docs/HEALTH_APPS_DECLARATION.md` §3–§4).
3. Data safety form updated (`docs/PLAY_DATA_SAFETY_DRAFT.md`).
4. `versionCode 6` / `versionName "1.2.0"` set and committed.
5. Signed AAB built with JDK 21, SHA-256 recorded.
6. Upload to **closed testing** first; production rollout only on explicit approval.
