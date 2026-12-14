# Play release notes — 1.6.0 (version code 12)

Draft only. Do not upload until the real-device test week and explicit approval.

## Short "What's new" (Play, keep under 500 characters)

Groups, challenges and private progress check-ins.

- Rank → Groups: a private group of up to 20 friends, joined by 8-character code.
- Challenges: 7/14/30 days for workouts, active days or synced steps. Manual entries never count.
- Health Hub → Progress: private photos, measurements and notes.
- Health Connect connects per device.
- Focus Mode shows a live unlock countdown; camera reps are steadier.
- Step XP: 1 XP per 1,000 steps (max 20), so short walks are 0 XP by design.

## Long / in-app changelog

See `src/pages/Changelog.jsx` (entry dated 2026-12-13).

## Upload checklist

- [x] Worker deployed (`wrangler deploy`, version `45a3709e`, 2026-12-13) so
      `/social/group-*` and `/social/challenge-*` exist before the client calls them.
- [x] `firestore.rules` deployed (`firebase deploy --only firestore:rules`, 2026-12-13).
- [ ] `npm test` and `npm run test:rules` green.
- [ ] `npm run cap:sync` and a release AAB built with JDK 21.
- [ ] Real-device pass: group create/join/leave, challenge refresh, progress
      photo save/delete, Health Connect per-device prompt, Focus unlock
      countdown, emergency call still reachable.
- [ ] Data safety walkthrough completed (`docs/PLAY_DATA_SAFETY_DRAFT.md` §1.6.0).
