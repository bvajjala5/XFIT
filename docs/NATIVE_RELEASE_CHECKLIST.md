# Native release checklist — preparation only

**Do not run any step in this file without explicit approval.** Website changes deploy to Cloudflare Pages automatically from `main`; Android and iOS releases do not.

> v5 preparation (2026-12-04): the website now has Apple Health / Google Health connect options, Focus Mode V1 (in-app only), the beginner first-run setup and the Rank preview. None of this reaches the installed app until a v5 native bundle is approved, built and reviewed.

## Current state

- Package / bundle id: `com.uttar.fitness`
- Android: `minSdkVersion = 24`, `targetSdkVersion = 36`
- Closed test **2.0 (v4)** is published: `versionCode = 4`, `versionName = "1.1.0"`
- Next Android release is expected to be `versionCode = 5`, `versionName = "1.2.0"` unless you decide otherwise
- Production access needs 12 testers opted in for 14 continuous days; the earliest realistic production-access date is around **Dec 11** (verification window started with v4 opt-ins)
- Testers on any closed-test build only get new website work after a v5 native bundle is built, uploaded and reviewed — website deploys alone do not update the installed app

## Play declarations status (verified 2026-12-09)

- **Health apps:** Actioned. Activity and fitness + Nutrition and weight management. No Health Connect data types declared (v4 requests none).
- **Location permissions:** declaration submitted for review on 2026-12-09. v4 requests `ACCESS_FINE_LOCATION` (foreground only), used for live run tracking. Background question answered No. Compliance deadline: **2027-01-28**.
- **Sign in details (App access):** Actioned. A dedicated reviewer Google account is configured with instructions; credentials live in Console only.
- **Data safety, Content ratings, Target audience, Advertising ID, Privacy policy:** Actioned.
- **Production access:** "Apply for production" is disabled as of 2026-12-09 — the 14-day closed-test window is not complete yet.
- **Pending review:** the location declaration only. Google's dialog says reviews are typically completed within 7 days.

Rollout steps, monitoring thresholds, rollback and console hardening: `docs/LAUNCH_READINESS.md`.

## Health apps declaration (do now, no build)

The Health apps declaration is required on **every track**, including closed testing, even when the app requests no Health Connect permissions.

- v4 requests **no** health permissions — answer "No" to Health Connect use.
- v5 will request **steps only**, read-only. Do not add other data types.
- Full answers, per-type justification and rationale copy: `docs/HEALTH_APPS_DECLARATION.md`.
- Reviewer account setup: `docs/PLAY_REVIEW_ACCESS.md`.
- Privacy policy health-data section: `https://xfit-bpe.pages.dev/privacy`.

## Gate before anything native

1. Confirm you approve an Android v4 build/upload.
2. Confirm the closed-test requirement is satisfied, or confirm you intentionally want another closed-test release only.
3. Confirm no tester-list changes are wanted.
4. Confirm Play Data Safety wording from `docs/PLAY_DATA_SAFETY_DRAFT.md` after review.
5. Confirm Firestore rules are untouched unless separately approved.

## Android v4 sequence

```bash
git checkout main
git pull --ff-only
npm ci
npm run lint
npm test
npm run build
```

1. Bump `versionCode` from `3` to `4` in `android/app/build.gradle`. Keep `applicationId "com.uttar.fitness"`.
2. Run `npm run cap:sync`. This runs the clean/build/sync/asset scripts and bundles `dist` into the native app.
3. Confirm the native app has no remote `server.url` setting; it must load the bundled `dist`.
4. Open Android Studio (`npm run cap:open:android`) and build a signed AAB using the existing local keystore.
5. Keep the keystore local. Do not copy it off-machine or upload it anywhere without explicit approval.
6. Smoke-test the AAB or installed build: sign-in, workout player one-screen layout, Today’s Focus card, chat, run import, food picker, and form check.
7. Upload to the **closed test** track as v4. Do not move to production or change the tester list without approval.
8. Record the AAB SHA-256, version code, and release notes.
9. Keep “Prevent installs on risky devices” off during closed testing unless you decide otherwise.

## Do not do implicitly

- No `cap:sync`, AAB build, or upload before approval.
- No `versionCode` bump before approval.
- No Play listing, Data Safety, tester list, rollout, or production change before approval.
- No Firestore rules edit or deploy.
- No TestFlight, App Store submission, or external iOS distribution.
- No response to device-specific tester reports by rebuilding/publishing without a screenshot, device details, and your approval.

## iOS note

iOS remains local-testing only for now. Signing team, trusted connected iPhone, Firebase iOS app registration, `GoogleService-Info.plist`, and `REVERSED_CLIENT_ID` are still prerequisites for native Google sign-in on device. TestFlight requires a paid Apple Developer Program and your explicit approval.

## Android v5 sequence (plan only)

Same sequence as v4, with these v5 specifics. Implementation detail, plugin choice, data contract and test matrix: `docs/V5_HEALTH_CONNECT_PLAN.md`.

1. Bump `versionCode` from `4` to `5`, `versionName` to `"1.2.0"` in `android/app/build.gradle` (and keep `package.json` in sync).
2. Wire native health sync before the build: Google Health (Health Connect) on Android and Apple Health (HealthKit) on iOS. Keep both opt-in, read-only and on-device; ask for permission explicitly on first use. Request **steps only** in the first release (see `docs/HEALTH_APPS_DECLARATION.md`).
3. Do not ship the Rank/XP social layer in v5. v5 is groundwork only: health sync plus the server-side XP event model.
4. Update `docs/PLAY_DATA_SAFETY_DRAFT.md` and the Play Data Safety form before uploading, since health data categories change.
5. Build the signed AAB, record SHA-256, upload to **closed testing** first, and get explicit approval before any production rollout.
6. Rollback: keep the previous v4 AAB and its SHA-256 on hand; if v5 crashes or fails a health permission flow, halt the rollout and re-upload the v4 bundle.

## v5 tester notes (draft)

- “Settings → Profile → Health data now lets you choose Apple Health or Google Health. Nothing is read until you connect and approve the permission.”
- “Focus Mode is in-app only in this build. It never locks other apps, and emergency calling always works.”
- “The Rank tab is an opt-in preview and stays local-only in v5.”
