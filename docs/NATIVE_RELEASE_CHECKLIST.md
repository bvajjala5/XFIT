# Native release checklist — preparation only

**Do not run any step in this file without explicit approval.** Website changes deploy to Cloudflare Pages automatically from `main`; Android and iOS releases do not.

> Release numbering is by **version code**, not by doc names. `1.1.1` = `versionCode 5` (dialog fix),
> `1.2.0` = `versionCode 6` (Health Connect), `1.3.0` = `versionCode 7` (social). See
> `docs/HEALTH_CONNECT_PLAN.md` §1.

## Current state

- Package / bundle id: `com.uttar.fitness`
- Android: `minSdkVersion = 26` (raised from 24 for `@capacitor/health-fitness` 1.0.4), `targetSdkVersion = 36`
- **1.1.1** (`versionCode 5`) is **live in closed testing**: "Available to selected testers", released Dec 11, 100% rollout, 178/178 countries
- **Production access: approved 2026-12-12.** The Production track now offers "Create new release"; nothing is uploaded to production yet
- **1.2.0** (`versionCode 6`, Health Connect) is built, signed, uploaded to closed testing as "Closed test 1.2.0 (Health Connect)", and **submitted for review on 2026-12-12** together with the updated Health apps declaration. AAB SHA-256 `f6cf5cc01e67b3069ad4d02cd740d5cb1eee65709324fdff5ba72e8b9859516f`
- Closed-test eligibility is **met** (verified 2026-12-11): release published, 12+ testers opted in, 14+ continuous days
- Data safety already declares Health info and Fitness info as collected, optional and not shared, so no Data safety edit was needed for 1.2.0
- **Do not promote 1.2.0 to production without explicit approval.**
- Uploading a new closed-test build does **not** reset the tester window or affect the production-access review
- Testers on any closed-test build only get new website work after a new native bundle is built, uploaded and reviewed — website deploys alone do not update the installed app
- **1.2.0 dependency work is done (2026-12-12):** Capacitor packages upgraded to the 8.x line, `@capacitor/health-fitness` 1.0.4 added, and `cap:sync` run. `android/app/src/main/AndroidManifest.xml` now declares exactly the six enabled metric read permissions (steps, distance, heart rate, sleep, blood oxygen, weight); no total-calories permission (see `docs/HEALTH_CONNECT_PLAN.md` §4.1). The manifest guard test passes.
- The Cap 8 CLI requires Node >= 22 (installed at `/private/var/folders/_1/1vw3tqmx7g55v68dbt2f1bsr0000gp/T/opencode/node22/node-v22.24.0-darwin-arm64/bin` for this machine).
- `versionCode` is `6` / `versionName "1.2.0"` in `android/app/build.gradle` and `package.json`, committed with the build.

## Play declarations status (updated 2026-12-12)

- **Health apps:** Activity and fitness, Nutrition and weight management, and Sleep management selected; all six Health Connect read permissions (steps, distance, heart rate, sleep, oxygen saturation, weight) justified in Step 2. Saved and submitted with the 1.2.0 release for review.
- **Location permissions:** declaration submitted for review on 2026-12-09. The current build requests `ACCESS_FINE_LOCATION` (foreground only), used for live run tracking. Background question answered No. Compliance deadline: **2027-01-28**.
- **Sign in details (App access):** Actioned. A dedicated reviewer Google account is configured with instructions; credentials live in Console only.
- **Data safety:** Actioned. Already declares Health info and Fitness info (optional, app functionality/personalization, not shared), which matches 1.2.0, so no edit was required.
- **Content ratings, Target audience, Advertising ID, Privacy policy:** Actioned.
- **Production access:** approved 2026-12-12. Production track is active for a first release.
- **In review (submitted 2026-12-12):** 1.2.0 closed-testing release + Health apps declaration. Quick checks took up to ~14 minutes before review; Google review is typically 7 days or less.

Rollout steps, monitoring thresholds, rollback and console hardening: `docs/LAUNCH_READINESS.md`.

## Health apps declaration

The Health apps declaration is required on **every track**, including closed testing, even when the app requests no Health Connect permissions.

- **1.2.0** requests six Insights types, all read-only: steps, distance, heart rate, sleep, oxygen saturation, weight. Each has a per-permission justification in the Console form. Active calories are omitted because the plugin only exposes total energy; active calories, resting heart rate and sleep quality stay manual.
- Full answers, per-type justification and rationale copy: `docs/HEALTH_APPS_DECLARATION.md`.
- Reviewer account setup: `docs/PLAY_REVIEW_ACCESS.md`.
- Privacy policy health-data section: `https://uttarfitness.pages.dev/privacy`.

## Gate before anything native

1. Confirm you approve an Android build/upload, and which one: **1.1.1** (recommended) or a rebuild of the current version code.
2. Confirm the closed-test requirement is satisfied, or confirm you intentionally want another closed-test release only.
3. Confirm no tester-list changes are wanted.
4. Confirm Play Data Safety wording from `docs/PLAY_DATA_SAFETY_DRAFT.md` after review.
5. Confirm Firestore rules are untouched unless separately approved.

## Android 1.1.1 sequence

```bash
git checkout main
git pull --ff-only
npm ci
npm run lint
npm test
npm run build
```

1. Bump `versionCode` from `4` to `5` and `versionName` to `"1.1.1"` in `android/app/build.gradle`; keep `package.json` in sync. Keep `applicationId "com.uttar.fitness"`.
2. Run `npm run cap:sync`. This runs the clean/build/sync/asset scripts and bundles `dist` into the native app.
3. Confirm the native app has no remote `server.url` setting; it must load the bundled `dist`.
4. Open Android Studio (`npm run cap:open:android`) and build a signed AAB using the existing local keystore.
5. Keep the keystore local. Do not copy it off-machine or upload it anywhere without explicit approval.
6. Smoke-test the AAB or installed build: sign-in, **Profile → Delete Account shows the confirmation dialog and Cancel works**, Export shows its dialog, Profile dropdowns open, workout player one-screen layout, Today's Focus card, chat, run import, food picker, and form check.
7. Upload to the **closed test** track. Do not move to production or change the tester list without approval.
8. Record the AAB SHA-256, version code, and release notes.
9. Keep "Prevent installs on risky devices" off during closed testing unless you decide otherwise.

> **JDK note (hit during the 1.1.1 build):** Gradle 8.11.1 / AGP 8.9.1 reject Java 25, which is what
> Android Studio's bundled JBR currently ships (`Unsupported class file major version 69`). Build with
> JDK 21: `export JAVA_HOME="/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home"`. In
> Android Studio, set Gradle JDK to 21 under Settings → Build, Execution, Deployment → Build Tools → Gradle.

## 1.1.1 release notes (draft, under 500 chars)

> Fixed an issue where the Delete Account and Export confirmations could open behind the Profile
> screen and make the page look frozen. Account deletion now also removes nested food-log entries.
> No other changes.

## Do not do implicitly

- No `cap:sync`, AAB build, or upload before approval.
- No `versionCode` bump before approval.
- No Play listing, Data Safety, tester list, rollout, or production change before approval.
- No Firestore rules edit or deploy.
- No TestFlight, App Store submission, or external iOS distribution.
- No response to device-specific tester reports by rebuilding/publishing without a screenshot, device details, and your approval.

## iOS note

iOS remains local-testing only for now. Signing team, trusted connected iPhone, Firebase iOS app registration, `GoogleService-Info.plist`, and `REVERSED_CLIENT_ID` are still prerequisites for native Google sign-in on device. TestFlight requires a paid Apple Developer Program and your explicit approval.

## Android 1.2.0 sequence (plan only)

Same sequence as 1.1.1, with these specifics. Implementation detail, plugin choice, data contract and test matrix: `docs/HEALTH_CONNECT_PLAN.md`.

1. Bump `versionCode` from `5` to `6`, `versionName` to `"1.2.0"` in `android/app/build.gradle` (and keep `package.json` in sync).
2. Commit `android/healthfitness.config.json` **before** the first `cap:sync`. Without it the plugin hook declares every Health Connect permission, which contradicts the Play declaration.
3. Upgrade to Capacitor 8 + `@capacitor/health-fitness@1.0.4`. Re-verify Google sign-in and deep links on device.
4. Wire native health sync on Android only. Keep it opt-in, read-only, foreground-only, per-metric permission. iOS/HealthKit waits.
5. Do not ship the Rank/XP social layer in 1.2.0. XP is a local preview only: no `xpEvents`, no rules change, no leaderboard.
6. Update `docs/PLAY_DATA_SAFETY_DRAFT.md` and the Play Data Safety form before uploading, since health data categories change.
7. Build the signed AAB, record SHA-256, upload to **closed testing** first, and get explicit approval before any production rollout.
8. Rollback: keep the 1.1.1 AAB and its SHA-256 on hand; if 1.2.0 crashes or fails a health permission flow, halt the rollout and re-upload 1.1.1. It has no health permission, so a downgrade cannot leave an orphaned grant.

## 1.2.0 tester notes (draft)

Paste-ready Play "What's new", tester message and listing insert: `docs/PLAY_RELEASE_NOTES_1.2.0.md`.

- "Settings → Profile → Health data now lets you choose Apple Health or Google Health. Nothing is read until you connect and approve the permission, and you can allow some metrics and decline others."
- "Insights shows where each number came from: Health Connect or a manual entry."
- "Focus Mode is in-app only in this build. It never locks other apps, and emergency calling always works."
- "The Rank tab is an opt-in preview. XP from health data is not saved until the leaderboard opens in 1.3.0."
