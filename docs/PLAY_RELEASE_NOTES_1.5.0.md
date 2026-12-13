# Play release notes — 1.5.0 (versionCode 11)

Focus Mode release. Builds on 1.4.0 (leaderboards) with Android app locking,
plus this session's fixes: join-screen advance after joining, server-side
friend requests, XP mirroring onto public profiles, live Global league table.

- Branch: `main`
- AAB: `android/app/build/outputs/bundle/release/app-release.aab`
- SHA-256: `fae90cb7dcd4778c358390d06198e478369743b0d2efd4c68a161376462e753c`
- Signed with the configured local upload key (`jarsigner -verify` exit 0)
- `versionCode 11`, `versionName "1.5.0"`, `package.json` 1.5.0
- Native debug symbols: `FULL` (inside the AAB)
- Manifest checked: `PACKAGE_USAGE_STATS`, `SYSTEM_ALERT_WINDOW`,
  `FOREGROUND_SERVICE_SPECIAL_USE` and the `FocusGuardService` foreground
  service are present; lock overlay button opens `/focus` check-in

## Status: built locally, NOT uploaded (2026-12-13)

Owner-approved sequence — do not deviate without explicit approval:

1. Test on the website (leaderboard + in-app Focus check-in) — in progress.
2. Upload vc11 to **closed testing** only, after Play declarations in
   `docs/PLAY_DECLARATION_PACK_FOCUS.md` are submitted (FGS `specialUse`,
   usage access, reviewer notes + demo video) and the privacy §12 Focus
   section is live on the website.
3. Closed-test week incl. friend-device checks (in-call screen never
   covered, OEM battery/process-kill behaviour, Android 13/14 spot-check).
4. Only then promote vc11 to production (discard the held 1.3.2 production
   draft; public users jump straight to 1.5.0).

Nothing in this build is submitted to Play Console yet. Ask the owner
before any Play submission, website push of the privacy change included
(the privacy page update must go live before the vc11 submission).

## Closed-testing release notes (paste, under 500 chars)

> Focus Mode is here on Android: pick distracting apps, do a short
> camera-counted workout, and they unlock. Emergency calling, the dialer,
> Home and Settings are never blocked. This update also fixes joining
> Rank, friend requests, and makes XP and the Global league update live.
