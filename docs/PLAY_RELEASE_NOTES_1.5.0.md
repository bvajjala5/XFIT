# Play release notes — 1.5.0 (versionCode 11)

Focus Mode release. Builds on 1.4.0 (leaderboards) with Android app locking,
plus this session's fixes: join-screen advance after joining, server-side
friend requests, XP mirroring onto public profiles, live Global league table.

- Branch: `main`
- AAB: `android/app/build/outputs/bundle/release/app-release.aab`
- SHA-256: `0950de7c2c6b3b16cf93a14ba3c993a83278f86a2db99e183825eaa254533d61`
  (includes tab-bar slide/haptics, lock-screen logo, auto-arm locking;
  this exact bundle replaced the earlier draft upload on 2026-12-13)
- Signed with the configured local upload key (`jarsigner -verify` exit 0)
- `versionCode 11`, `versionName "1.5.0"`, `package.json` 1.5.0
- Native debug symbols: `FULL` (inside the AAB)
- Manifest checked: `PACKAGE_USAGE_STATS`, `SYSTEM_ALERT_WINDOW`,
  `FOREGROUND_SERVICE_SPECIAL_USE` and the `FocusGuardService` foreground
  service are present; lock overlay button opens `/focus` check-in

## Status: SUBMITTED for review with FGS declaration (2026-12-13)

- vc11 alpha release (newest bundle `0950de7c…`, 100% rollout) submitted
  for review together with the saved FGS `specialUse` declaration
  (video: owner's real emulator recording, edited with title card +
  captions, https://files.catbox.moe/mnwty1.mp4). Publishing overview
  shows it under "Changes in review"; the 2 country changes remain
  saved-for-later (not submitted). Managed publishing is off, so on
  approval it publishes to closed testers automatically.
- Owner approved the submission explicitly before sending.

## Status: vc11 draft uploaded, FGS declaration saved, NOT submitted (2026-12-13)

- vc10 (1.4.0) was approved and published to closed testing on Dec 13.
- The held 1.3.2 production draft was **discarded** (bundle remains in the
  artifact library); its two country changes remain saved-for-later for the
  eventual vc11 production promotion.
- vc11 AAB uploaded to **Closed testing (alpha)** as a draft release
  (100% rollout staged, release notes set, saved — preview shows only the
  known non-blocking debug-symbols warning).
- FGS `specialUse` declaration completed and saved (subtype "Other",
  description from the declaration pack, demo video
  `https://files.catbox.moe/mnwty1.mp4` — a real emulator recording, edited with title card + captions:
  Focus page → pick Clock → camera check-in → lock overlay → open
  check-in → emergency hold unlock → Settings/dialer. A copy also sits in
  Drive as `focus-declaration-demo.mp4`, currently sharing-restricted.)
  App content lists it as "Ready to send for review".
- No separate Usage Access declaration form exists in the console (the
  release preview flagged only the FGS error); usage access is covered by
  the FGS declaration, reviewer notes and the privacy section.
- Publishing overview pending: vc11 alpha draft (save-for-later), 2 country
  changes (save-for-later), FGS declaration ("what you've told us").
  **Nothing has been sent for review.** Submitting must bundle vc11 +
  declaration together; ask the owner first.

## Original plan (superseded by the status above)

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
