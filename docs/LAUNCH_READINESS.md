# Launch readiness — production rollout runbook

**Status: preparation only.** Nothing here runs without explicit approval. This is the checklist for
promoting the launch build to production.

**Which build.** The currently published build is `1.1.0` (`versionCode 4`), which has a real bug:
the Delete Account and Export dialogs render behind the Profile sheet, so the page appears frozen.
That is a Play data-deletion risk, not just a UX problem. The recommended launch build is therefore
**`1.1.1` (`versionCode 5`)**, which is the `1.1.0` code plus the dialog stacking fix (`f38b8cc6`),
already verified on the live site.

Fallback: promote `1.1.0` only if you deliberately accept the deletion bug and rely on the email
deletion path in the privacy policy. The runbook below works for either build; substitute the
version numbers you actually promote.


App: `com.uttar.fitness` — Play app ID `4974150035543646550`
Site: `https://uttarfitness.pages.dev` — Cloudflare Pages project `xfit`
AI proxy: Cloudflare Worker `xfit-ai-proxy` — Firebase project `xfit-723dd`
Support: `uttarfitness.support@gmail.com`

---

## 1. Before you press anything

- [ ] Production access is actually granted in Play Console. (Application submitted 2026-12-11 17:02;
  under review, usually 7 days or less. "Production: Inactive" means it is not granted yet.)
- [ ] The AAB in the closed track is the build you intend to ship; version code and name match.
- [ ] 12+ testers still opted in and the 14-day window is satisfied.
- [ ] Policy status shows **no issues** (health apps, location, sign-in all actioned).
- [ ] App access reviewer account still signs in.
- [ ] `docs/PLAY_DATA_SAFETY_DRAFT.md` still matches the build.
- [ ] Latest site deploy is healthy and `/privacy` loads the Health and Fitness Data section.
- [ ] AAB SHA-256 and file location recorded somewhere you can find under pressure.

## 2. Recording the artifact

Write these down before rollout; you will need them if you roll back:

| Field | Value |
| --- | --- |
| versionCode / versionName | 5 / 1.1.1 (recommended) or 4 / 1.1.0 |
| AAB SHA-256 | `f1c946500a4253ed20424037dafd9cffca2ec796cda36e8942c310a9b78ef12e` (1.1.1, built 2026-12-11) |
| AAB file location | `~/Desktop/xfit-builds/1.1.1/uttar-fitness-1.1.1-vc5.aab` (build output is git-ignored) |
| Upload date | 2026-12-11 — uploaded to closed testing as "Closed test 1.1.1 (dialog fix)"; in review |
| Track | closed (in review) → production |
| Rollout % | closed 100% (until testers verify); production not yet promoted |

## 3. Rollout sequence

Use a **staged rollout**, not 100% on day one.

1. Start at 10%.
2. Hold 24 hours. Check §4 signals.
3. 50% for 24 hours if clean.
4. 100% after 48–72 hours if clean.

Do not change listing copy, screenshots, or the tester list during the rollout window. One change at a
time, so a regression has a single suspect.

## 4. Signals to watch

There is no crash SDK in the app. Play Console is the primary crash source; Firebase and Cloudflare
cover the backend.

| Source | What to check | Cadence |
| --- | --- | --- |
| Play Console → Quality → Android vitals | User-perceived crash rate, ANR rate, wakeups, stuck partial wakelocks | 2×/day for 72h |
| Play Console → Quality → Crashes & ANRs | New crash clusters, affected devices, stack traces | 2×/day for 72h |
| Play Console → Ratings & reviews | 1–2 star reviews mentioning crashes, sign-in, workouts, AI | Daily |
| Play Console → Release → Production | Rollout status, device acquisition, install failures | 2×/day for 72h |
| Firebase Console → Authentication | Sign-in error spikes, quota warnings | Daily |
| Firebase Console → Firestore | Reads/writes/day vs. baseline, rule denials | Daily |
| Cloudflare → Worker `xfit-ai-proxy` | Error rate, CPU time, 429s, Gemini 4xx/5xx | Daily |
| Cloudflare → Pages `xfit` | Deploy health, 5xx rate | On deploy |
| Support inbox | Repeat reports of the same failure | Daily |

Google's bad-behaviour thresholds to treat as a stop sign: user-perceived crash rate **1.09%** and ANR
rate **0.47%**. A cluster affecting one device model is not automatically a stop sign; a rising rate
across models is.

## 5. First 72 hours — triage

| Severity | Example | Action |
| --- | --- | --- |
| **S0 — data loss or security** | Account deletion removes the wrong data, auth bypass, exposed key | Halt rollout immediately, fix, roll forward. |
| **S1 — app unusable** | Crash on launch, sign-in loop, blank screen after update | Halt rollout; assess hotfix vs. rollback. |
| **S2 — core feature broken** | Workout player crash on one device model, AI always 500, run import fails | Fix forward with a patch release; note in release notes. Do not halt unless the rate climbs. |
| **S3 — cosmetic/content** | Layout shift, copy typo, wrong icon | Batch for the next release. |

Rules:
- One incident owner, one channel. Post the timestamp, version, device, and reproduction steps before
  theorizing.
- Do not rebuild or re-upload in response to a single unverified report. Get device model, Android
  version, build number, and a screenshot first.
- Never ask a user for their password. Reviewer credentials stay in Play Console only.

## 6. Rollback

**Before 100% rollout (preferred):** halt the staged rollout in Play Console. Existing installs keep
the build they have; new installs stop receiving the new version. No rebuild needed.

**After 100%:** you cannot downgrade `versionCode`. Roll **forward** with a patch build
(`versionCode +1`) that reverts the offending change. Keep the last known-good AAB and its SHA-256.

**Backend:** the Worker can be rolled back from the Cloudflare dashboard deploy history. Firestore
rules changes cannot be "rolled back" automatically — keep the previous rules file in git and redeploy
it deliberately.

## 7. Console hardening (do once, before or during rollout)

These are account-level protections, not app changes.

1. **Firebase API key — API restrictions: already applied (verified 2026-12-11).** The browser key used by
   the web app and the Android WebView is restricted to 25 Firebase/GCP APIs in Google Cloud Console →
   APIs & Services → Credentials. It includes Identity Toolkit, Token Service, Firebase Installations,
   Firestore, Storage for Firebase, and FCM Registration — everything the client SDK calls. No edit is
   needed. Do **not** add an HTTP-referrer (Website) restriction to this shared key: the same key is used
   inside the Capacitor WebView (`https://localhost` on Android, `capacitor://localhost` on iOS), and
   referrer rules are a common cause of WebView sign-in breakage. If you want referrer restrictions
   later, create separate web and Android keys first and test sign-in on a real device.
2. **Gemini budget guard.** Google Cloud → Billing → Budgets & alerts: a small monthly budget with
   alerts at 50/90/100%. Optionally cap quota on the Generative Language API. Uttar AI is free to
   users; this protects you from a runaway key, not from users.
3. **Worker secret check.** `npx wrangler secret list` for `xfit-ai-proxy` must show
   `GEMINI_API_KEY`. The value never goes in the repo, chat, or docs.
4. **Cloudflare access.** Confirm 2FA on the Cloudflare account and that only you can deploy `xfit`.
5. **Firebase console access.** Confirm 2FA on the Google account that owns the project, and that the
   reviewer account is the only extra login.
6. **Play Console.** Confirm 2FA and that the owner-transfer notice is resolved or intentionally left
   to expire (decision needed by Dec 30).

Optional, later: Firebase App Check for the web/Android app, Crashlytics for native crash visibility.
Neither is required for the launch build.

## 8. Comms templates

**Tester / early user, known issue:**
> Thanks for the report — I can reproduce it. A fix is going out in the next update. If you can share
> your device model and Android version, that helps me confirm it.

**Review response, crash report:**
> Sorry about that — this is fixed in the latest update. If it still happens after updating, email
> uttarfitness.support@gmail.com with your device model and I'll look into it directly.

**Halt notice (internal):**
> Rollout halted at X% on <date> because <signal>. Last known-good is <versionCode/versionName>. Next
> action: <fix / roll forward> by <owner>.

## 9. Launch-day checklist

- [ ] Approve the promotion explicitly.
- [ ] Promote the approved build (recommended: `1.1.1`, versionCode 5) to production at 10%.
- [ ] Record rollout start time and percentage.
- [ ] Verify the Play listing opens and the app installs from a clean device.
- [ ] Sign in with a non-test account and complete one workout, one AI message, one food log.
- [ ] Confirm the Worker returns 200 for an authenticated AI call and 401 without a token.
- [ ] Confirm `/privacy` is reachable from the in-app link.
- [ ] Set calendar reminders for the 24h and 72h checkpoints.

## 10. Week-one follow-ups

- Read every review; reply only to substantive reports.
- Check the Firestore read/write trend against the pre-launch baseline.
- Confirm account deletion works end to end on a real account (including `foodLogs/*/entries`, now
  covered by the inventory test).
- Decide whether Crashlytics is worth adding for 1.2.0.
- Do not start 1.2.0 native work until the rollout is stable and the launch AAB is archived.
