# Play release notes — 1.4.0 (versionCode 10)

Social/leaderboard release. **No Focus Mode app locking in this build**
(Focus native guard ships in 1.5.0 / vc11 after its closed-test week and
declarations).

- Branch: `release/1.4.0`
- Commit: `98b3e229`
- AAB: `android/app/build/outputs/bundle/release/app-release.aab`
- SHA-256: `a5f6744abc0b5e056a08346116b97bcce0f16268a2d469f580a0b42252942191`
- Signed with the configured local upload key (`jarsigner -verify` exit 0);
  Play Console will confirm it matches the key used for vc9
- `versionCode 10`, `versionName "1.4.0"`, `package.json` 1.4.0
- Native debug symbols: `FULL` (inside the AAB)
- Manifest checked: no `PACKAGE_USAGE_STATS`, `SYSTEM_ALERT_WINDOW` or
  `FOREGROUND_SERVICE_SPECIAL_USE`; no Focus service/activity; the bundled
  Focus page renders the in-app-only V1 copy

## Closed-testing release notes (paste, under 500 chars)

> Leaderboards are here. Join from Rank to share your XP, level, streak and
> weekly league with other opted-in members, add friends by code, and leave
> any time — your email and raw health data stay private. This update also
> makes XP awards more reliable and documents leaderboard privacy. Focus
> Mode remains an in-app check-in in this release.

## Upload steps (manual, Play Console)

1. Play Console → Uttar Fitness → Testing → Closed testing → Create new release.
2. Upload the AAB above; confirm versionCode **10** / version **1.4.0**.
3. Release name: `Closed test 1.4.0 (Social)`.
4. Paste the release notes above.
5. Do **not** change the tester list. Do **not** promote to production.
6. Submit for review; record the review status and keep the AAB hash above.

## After upload

- Verify the closed-test track shows 1.4.0 (10) and the existing testers
  remain opted in.
- Kill switch stays `config/social { enabled: false, allowlistUids: [...] }`
  until the policy pack and production flip are approved.
- Focus vc11 is built from `main` (which keeps the verified overlay guard)
  after this release's closed-test week.
