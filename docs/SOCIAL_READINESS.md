# Social layer readiness plan — release 1.3.0

**Status: shipped in 1.4.0 (vc10, closed testing) and enabled 2026-12-13 — see
`docs/IMPLEMENTATION_PLAN_SOCIAL_FOCUS.md` and the enablement/abuse-test record in
`docs/PLAY_RELEASE_NOTES_1.4.0.md`.** `config/social.enabled` is now `true`
(allowlist preserved as a safety net); rollback is flipping it back to `false`.
1.2.0 shipped health sync groundwork; the social layer is the first release allowed to make
progress visible to other people.

Companion spec: `docs/XP_MODEL_SPEC.md` (server-side trust rules) and `docs/HEALTH_CONNECT_PLAN.md`
(the data the social layer depends on).

Release numbering is by version code; see `docs/HEALTH_CONNECT_PLAN.md` §1.
Shipped since this doc was written: `versionCode 7` / `1.3.0` (closed-testing R8 build) and
`versionCode 9` / `1.3.2` (first production release, submitted 2026-12-12). The social layer is
proposed as `versionCode 10` / `1.4.0` in the implementation plan.

Gate interpretation (2026-12-12): gates 1–2 below are production-shipping gates.
Coding behind the `config/social` kill switch (default off) starts in parallel with the
production review; no social write reaches users until gates 3–7 are built and the
production-promotion gate (date reached or recorded waiver) is satisfied.

---

## 1. Hard gates (all must be true before social work starts)

1. **1.1.1 is live and stable** in production for at least two weeks; crash/ANR rates below Google thresholds.
2. **1.2.0 is live** with health sync working on Android 13 and 14+, and permission/revocation flows tested.
3. **Server XP ledger exists** — not client totals. Idempotent, rate-limited, auditable.
4. **Deletion and export cover every new collection.** The inventory test in
   `src/lib/userDataInventory.test.mjs` must pass with the 1.3.0 collections added.
5. **Moderation exists before the first public write.** Report, block, and a response path; otherwise
   Play's user-generated-content policy is a rejection risk.
6. **Privacy policy updated** for public profiles, handles, and leaderboard visibility.
7. **No AI writes** to social data. Suggestions stay read-only until the user acts.

If any gate is false, 1.3.0 slips. None of them block 1.1.1 or 1.2.0.

## 2. Scope proposal

### In

- Opt-in public profile: handle, avatar, level, XP total, streak. No email, no real name, no location.
- Friends (mutual follow) and a friends leaderboard.
- Global leaderboard with a minimum-activity threshold, so a new account cannot rank by signing up.
- Block and report, with a local hide plus a server report record.
- A settings switch to leave the leaderboard and hide the profile.

### Out

- Direct messages, comments, photo sharing, feeds.
- Location, workout routes, or health values visible to anyone else.
- XP from manual entries, check-ins, or AI actions.
- Cross-source health bridging, teams, prizes, or paid ranking.

## 3. Data model (draft)

All new collections live under the existing user or at the top level, and all must be added to
`USER_DATA_COLLECTIONS` or the deletion walker.

| Path | Purpose | Notes |
| --- | --- | --- |
| `users/{uid}/xpEvents/{eventId}` | Append-only ledger | `type`, `xp`, `durationBucket`, `modeSignature`, `createdAt`. No raw health values |
| `users/{uid}` | `xpTotal`, `level`, `streakDays`, `publicProfile` | Server-written totals only |
| `profiles/{uid}` | Public projection | Handle, avatar, level, XP, streak. Written by server, not client |
| `handles/{handle}` | Uniqueness claim | Lowercased, reserved words blocked |
| `friendships/{pairId}` | Mutual follow | `members: [uidA, uidB]`, `status`, `createdAt` |
| `blocks/{uid}/blocked/{targetUid}` | Block list | Client-readable by owner only |
| `reports/{reportId}` | Moderation queue | Reporter, target, reason enum, status. No free text |

Rules of the model:
- Clients may read their own ledger and the public projection. Clients never write XP.
- The public projection contains counts and a handle only.
- Deleting an account deletes ledger, profile, handle claim, friendships, blocks, and reports by that
  user; the deletion walker and its test must be extended in the same change.

## 4. XP and ranking

Reuse `docs/XP_MODEL_SPEC.md` verbatim:

- XP is computed from **verified log writes**, never from a client-submitted total.
- Manual steps/calories/weight/sleep/food/check-ins earn **zero** XP. Permanent rule.
- Health-based XP requires `steps_source === 'health_connect'` and a valid permission grant.
- Per-user daily cap; one ledger row per log ID; duplicate writes award nothing.
- Duration sanity: ignore fragments under 10 seconds.
- Reject future timestamps.

Implementation (settled 2026-12-12): **Cloudflare Worker + Firestore REST**.
Cloud Functions needed Blaze, which this project does not have; the Worker
replaces them (see `IMPLEMENTATION_PLAN_SOCIAL_FOCUS.md` §3.1). XP is never
client-computed.

Leaderboard reads should be a single precomputed document per scope
(`leaderboards/{weekKey}_{league}` written by the weekly rollover), not a
client-side scan.

## 5. Social safety

- Profiles are opt-in and private by default. Joining the leaderboard is a separate explicit action.
- Handle rules: 3–20 chars, letters/numbers/underscore, reserved-word blocklist, impersonation check.
- Block hides both directions; report creates a queue entry with an enum reason only.
- No free-text anywhere in 1.3.0 that other users can see. This keeps moderation tractable.
- 13+ gate already exists; do not add features that assume under-13 use.
- Never expose precise location, route geometry, health values, or email.
- Rate-limit profile and handle changes.

## 6. Play policy work

- **User-generated content policy:** requires reporting/blocking and moderation. 1.3.0 must ship both.
- **Data safety:** ✅ verified 2026-12-13 — every public profile field maps to a
  type already declared collected/optional/not shared (User IDs, Photos, App
  interactions, Other user-generated content, Health/Fitness). No form edit was
  needed; mapping table in `docs/PLAY_DATA_SAFETY_DRAFT.md` §1.4.0 delta.
- **Health apps declaration:** unchanged from 1.2.0 as long as no new health type is added.
- **Content rating:** ✅ re-checked 2026-12-13 — existing IARC rating already
  covers Users Interact + User Content Sharing (can be reported); no new
  questionnaire needed.
- **Account deletion:** must cover the new collections and the public projection.

## 7. Release plan

1. Build the server ledger and public projection behind a remote flag (`config/social`, default off).
2. Ship 1.3.0 with the flag **off** in closed testing; verify nothing writes.
3. Internal accounts only: enable friends + leaderboard, verify XP math against a fixture.
4. Closed test with 10–20 opted-in testers for one week. Check abuse paths: duplicate logs, clock
   changes, replayed requests, handle squatting.
5. Production at 5–10% staged rollout with the kill switch reachable in under a minute.
6. Widen only after a clean week.

Kill switch: a single Firestore document the app reads on launch and on foreground
(`config/social: { enabled: false }`). Setting it false hides all social UI and stops writes; it must
not block workouts, logging, or AI.

## 8. Effort shape

| Work | Estimate |
| --- | --- |
| XP ledger + aggregation + tests | 3–5 days |
| Public profile + handles + block/report | 3–4 days |
| Friends + leaderboards UI | 2–3 days |
| Kill switch + staged rollout plumbing | 1 day |
| Moderation queue (admin app) | 1–2 days |
| Policy/data-safety updates | 0.5 day |
| Closed test + fixes | 1–2 weeks |

## 9. Open decisions

1. **Server runtime:** settled — Worker + Firestore REST (Spark plan; Functions retired).
2. **Identity:** auto-generated handle vs. user-chosen handle at join time.
3. **Friends model:** mutual follow (recommended) vs. one-way follow.
4. **Global leaderboard:** all-time vs. weekly reset. Weekly is fairer and limits stale accounts.
5. **Moderation owner:** who reviews reports, and what the response SLA is.
6. **Public profiles for existing users:** default private (recommended) vs. prompt on next launch.
