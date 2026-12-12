# XP and leaderboard — server-side model spec (1.3.0 groundwork)

Status: **spec only**. Nothing here is built, deployed, or written by the website. Do not create
Firestore collections, Cloud Functions, or rules for this until explicitly approved.
Implementation sequencing and approval gates: `docs/IMPLEMENTATION_PLAN_SOCIAL_FOCUS.md`
(deploy remains gated there as "Gate A" even once the plan is approved).

## Goal

Award XP and ranks only from trusted, server-verified events so spam or manual entry cannot farm XP.
Uttar AI stays free and unaffected.

## Trusted event sources

| Event | Trust | XP |
| --- | --- | --- |
| Full workout completion (log write) | High — server validates the saved log | Most |
| Partial workout (log write) | Medium — scaled by logged sets/time vs target | Reduced |
| Abandoned session | Low — below duration threshold | None / minimal |
| Manual steps, calories, weight, sleep, food, check-in | None | **Never** |
| Verified step/activity from Health Connect or HealthKit | High after native sync + explicit permission | Eligible |
| Imported run file | Medium — validate fields, reject duplicates | Reduced |

## Server-side rules (functions or equivalent)

1. Compute XP only from successful log writes, never from client-submitted totals.
2. **Duration sanity:** ignore fragments under 10 seconds (matches `MIN_WORKOUT_SECONDS`).
3. **Signature/mode consistency:** exercise list, mode and timing must match the workout definition or a saved custom workout.
4. **Timestamp sanity:** reject future timestamps and duplicate events for the same log.
5. **Rate limits:** per-user daily cap on XP events so spam cannot farm.
6. **Health XP gate:** step/activity XP only after a verified health source event with explicit permission; aggregate/bucket only, never raw values.
7. **Manual stats:** steps, calories, weight, sleep, food and check-ins never earn leaderboard XP.
8. **Idempotency:** one XP event per log ID; re-processing the same write awards nothing extra.

## Data kept (counts and aggregates only)

- XP totals, level, and last-awarded timestamp per user.
- Per-event ledger: event type, XP delta, sanitized duration bucket, mode signature, created time.
- **Never** raw health values, prompts, food names, message content, file names/text, dates, or doc IDs in analytics or AI prompts.

## Leaderboard scope

- **Friends** first, then groups, then opt-in global leagues/percentile bands.
- Display name/avatar only; no real names or email search.
- Profile visibility opt-in; block, report and a full off switch required before Friends ships.
- No fake users, seeded activity or fabricated social proof.

## Release gate

- No Firestore rules or index deploy, no backend deploy, no native build, no Play change for this
  work without explicit approval.
- Update Play Data Safety before shipping any social graph or health-derived XP.
