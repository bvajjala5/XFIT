# Native release checklist — preparation only

**Do not run any step in this file without explicit approval.** Website changes deploy to Cloudflare Pages automatically from `main`; Android and iOS releases do not.

## Current state

- Package / bundle id: `com.uttar.fitness`
- Android: `minSdkVersion = 24`, `targetSdkVersion = 36`, closed test is `versionCode = 3`
- Next Android release is expected to be `versionCode = 4`, `versionName = "1.0"` unless you decide otherwise
- Closed test started **Nov 27, 10:51 AM**; production access needs 12 testers opted in for 14 continuous days
- Last known tester state was 12 testers opted in for 1 day, so the earliest realistic production-access date is around **Dec 11, 10:51 AM**
- Testers on v3 do **not** have the current website fixes or Uttar AI features until a native bundle is rebuilt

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
