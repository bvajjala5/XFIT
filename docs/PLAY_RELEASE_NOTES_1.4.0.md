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
- Kill switch was `config/social { enabled: false, allowlistUids: [...] }`
  until the policy pack cleared; flipped to `enabled: true` on 2026-12-13
  (see the update at the end of this file).
- Focus vc11 is built from `main` (which keeps the verified overlay guard)
  after this release's closed-test week.

## Status: uploaded and submitted (2026-12-12)

- Uploaded through Play Console (developer account **Uttar**, app
  `com.uttar.fitness`) to **Testing → Closed testing → alpha**.
- Release name: `Closed test 1.4.0 (Social)`; version code **10**,
  versionName **1.4.0**; 178 countries/regions; staged roll-out **100%**.
- Bundle accepted; Play reported 4.37 MB for new installs (931 KB update).
- **Submitted for review**; track summary shows
  “Release Closed test 1.4.0 (Social) — in review”.
- Submitting restarted the in-progress review (the 1.3.2 production review
  was still open), as Play warned — approved by the owner before sending.
- vc9 (1.3.2) is deactivated on the alpha track once vc10 is live; that is
  expected because only the new bundle was included.
- Tester list unchanged; production was **not** promoted.

### Notes for future uploads

- Release notes must be wrapped in a language tag, e.g.
  `<en-US>…</en-US>`, or Play rejects them (“text outside language tags”).
- Play warns “contains native code, and you've not uploaded debug symbols”
  even with `ndk { debugSymbolLevel 'FULL' }`. Capacitor ships prebuilt
  `.so` libraries, so the AGP option only covers project-built code; the
  warning is non-blocking and can be ignored (or native symbols uploaded
  separately from a symbols zip).

## Update: social enabled for everyone (2026-12-13)

- **Policy/Data Safety confirmation done.** Walked the live Play Data Safety
  form (step 5 preview) against what vc10 actually collects/shows. Every
  leaderboard field maps to a type already declared (collected, optional,
  not shared with third parties): handle + friend code → User IDs; avatar
  (Google profile photo) → Photos; XP/level/streak/weekly league → App
  activity (App interactions / Other user-generated content) plus the
  already-declared Health/Fitness totals it derives from. Raw health
  values, email, food logs and AI messages are never shown to other users
  (privacy §12). **No form edit was needed** — Save stayed disabled and the
  declaration was left untouched. Mapping table:
  `docs/PLAY_DATA_SAFETY_DRAFT.md` §1.4.0 delta.
- **Content rating re-check done.** The current IARC rating (2026-11-25)
  already includes interactive elements *Users Interact* and *User Content
  Sharing (users/UGC can be reported)* from the community workshop, so
  leaderboards fit the existing Everyone / PEGI 3 rating. No new
  questionnaire submitted.
- **Kill switch flipped.** `config/social.enabled` set to `true` via
  Firestore REST `updateMask` (service account), with
  `allowlistUids: ["sTxaKBaVxxdmvbUQ7k8JuZtVw4c2"]` preserved as a safety
  net. Verified by read-back. Clients poll the flag every 60 s, so builds
  containing the social UI (web + vc10 once its review passes) pick it up
  without an app update. Production vc9 does not contain the social UI and
  is unaffected until vc10 is promoted.
- **Non-allowlisted abuse test passed** (throwaway auth user, created and
  fully deleted afterwards; no test credentials stored anywhere):
  join while disabled → 403; reserved handle → 400; join → 200 with friend
  code; duplicate join → 409; run award → `awarded: 20`; replayed award →
  `already_awarded`; future-dated log → `future` (0 XP); nonexistent log →
  404; bad friend code → 400; resolve own handle → 400; change-handle to a
  taken handle → 409; leave → profile/handle/friend-code removed and
  `leaderboard_opt_in: false`; award after leave → `not_joined` (0 XP).
  Test user doc, logs, XP ledger entries and the auth account were deleted
  and verified gone.
- Rollback stays one write away: set `config/social.enabled` back to
  `false` (Worker checks it on every social call; clients re-poll within
  60 s).

## Update: production held; alpha-only resubmitted (2026-12-13)

Owner decision: 1.3.2 has placeholder-level features (no social, Focus
locking absent), so production stays **unsubmitted** until both features
are proven in closed testing. Sequence: leaderboard closed-test week
(1.4.0/vc10) → Focus closed-test week (1.5.0/vc11) → promote to production.

- Removed all of Submission 12's changes from review (Play's
  “Remove changes” is all-or-nothing), then used **Save for later** on the
  Production group so the 1.3.2 production release + both Countries/regions
  changes are held out, and resubmitted **only** the closed-testing alpha
  change (`Closed test 1.4.0 (Social)`, 100% rollout). Publishing overview
  now shows exactly 1 change in review (alpha) and the 3 production changes
  saved for later / not submitted.
- The held production draft will be discarded rather than submitted when
  vc11 is ready to promote — public users jump straight to 1.5.0.
- **Website parity verified on the live site** (`uttarfitness.pages.dev`
  serves the current `main` build; index hash matches local `dist`):
  - Leaderboard: signed-in web user sees the live Join flow on `/ranks`
    (same Worker backend; pages origin is CORS-allowed).
  - Focus Mode: `/focus` renders the compact in-app camera check-in
    (movement/reps + camera counting). App locking (overlay/usage access)
    is Android-only by platform necessity; the web copy says so honestly.
  - Returning visitors may briefly see the old cached pages until the
    service worker updates (server headers already revalidate `sw.js`
    and index).
