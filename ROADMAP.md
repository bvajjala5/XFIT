# Uttar Fitness Roadmap

_Last updated: 2026-12-13 (1.5.0/vc11 live in closed testing; 1.6.0/vc12 implemented locally — friend groups, consistency challenges, private progress check-ins, device-scoped Health Connect, steadier camera reps and clearer Focus unlock messaging — not uploaded or submitted)._

## Current gate: closed testing

Release `1.5.0` (version code 11) was approved and published to
`Closed testing - Alpha` on 2026-12-13 at 2:23 PM, full rollout, 178
countries/regions, managed publishing off. Production promotion is still
untouched and held for explicit approval.

**Next build — `1.6.0` (version code 12), implemented locally, not uploaded:**

- Rank → Groups: one private group of up to 20 opted-in friends per user,
  eight-character join code, owner/member controls, server-owned membership.
- Consistency challenges: 7/14/30 days for workouts, active days or
  health-synced steps; scores recomputed server-side on refresh; manual
  entries never count.
- Health Hub → Progress: private check-ins with weight, waist/chest/arms/thighs,
  an optional compressed photo and a note. Stored only in the owner's account.
- Health Connect connection state is device-scoped: a new phone shows
  “Connect on this phone” instead of inheriting another device's Connected flag.
- Focus Mode shows a live unlock countdown and re-lock time, persists whether
  the completed session actually locked apps, and no longer shows the stale
  “in-app only” line after a reload.
- Camera rep counting smooths joint angles, relaxes squat/push-up/curl/press
  thresholds and shows which half of the rep to do next.
- Step XP copy now states 1 XP per 1,000 steps (max 20); 57 steps is correctly
  0 XP.
- Friend Remove/Block/Report moved from inline rows into a tap-triggered sheet.

Do not upload vc12 or promote vc11 until the real-device test week and explicit
approval. The vc11 build remains the live closed-test build.

Earlier gate notes: *Release `Closed test 1.0` (version code 3) was approved and published on
2026-11-27 at 10:51 AM.* The `Closed testing - Alpha` track is Active and this is
its latest release. Play shows it as **Available to selected testers**.

- Closed-test web opt-in link: `https://play.google.com/apps/testing/com.uttar.fitness`
- Closed-test Android opt-in link: `https://play.google.com/store/apps/details?id=com.uttar.fitness`
- Google Group join link: `https://groups.google.com/g/uttar-fitness-closed-testers`
- Google Group email: `uttar-fitness-closed-testers@googlegroups.com`
- Feedback email: `bhanu.charan.vajjala@gmail.com`
- Countries/regions: all countries/regions (178 targeted)
- AAB SHA-256: `3f6b35046ab44f260f7cecfcfebe281b03fc19f47dcb4af176e02da69db75f1e`
- Play requirement: at least **12 testers opted in continuously for 14 days**
  before applying for production access. The current Play opt-in count was not
  rechecked on 2026-11-28; the Admin Control Hub showed 3 signed-in users.
- No full rollout or production release has been started.

The initial review submission covered 14 changes, including the closed-test
release, store listing, app content, data safety, privacy policy, and store
settings. The follow-up change switching closed-test testers to the Google Group
is also approved: Publishing overview has no pending changes and the track lists
`uttar-fitness-closed-testers@googlegroups.com` as the tester group. New group
members can access the test now.

On 2026-11-27, Slovenia was added to `Closed testing - Alpha` and approved; the
track listed India, Slovenia, and the United States. Later the same day, after a
tester in Japan hit a country block, the track was switched to all countries and
regions with explicit approval. It is now live: the track shows **178 targeted
countries/regions** and Publishing overview has no pending or in-review changes.
This was country/region configuration only — no new app upload or version-code bump.
Testers anywhere can now opt in without further country edits.

Google's 14-day requirement is about 12 testers staying opted in continuously; app
sign-ins are not counted. However, the production-access application asks about
tester engagement and whether testers used the app's features, so low sign-in is
still a real weakness. On 2026-11-28 (day 2) only 3 users appeared in the Admin
Control Hub. That is expected for downloads without Google sign-in, but it means
the next step is direct tester follow-up: confirm opt-ins, ask each tester to sign
in with Google, use one core flow, and reply with feedback. Recruit extra testers
above 12 to absorb dropouts.

## Tester UI feedback — 2026-11-28 (queued, not published)

Closed testers reported that the Welcome/Login screen's **Workouts**, **Run
tracking**, and **Nutrition** icons were too faint, that buttons needed clearer
margins and boundaries, and that Uttar AI's six preloaded prompts covered too much
of the screen.

Code changes made locally:

- Login feature icons and labels now use darker, higher-contrast colours inside
  subtle bordered chips.
- The Google sign-in and demo buttons now have stronger borders, shadows, and more
  vertical spacing.
- Uttar AI shows 3 compact suggestion cards by default, with a **Show 3 more
  ideas** toggle so all six prompts remain reachable without filling the screen.
- The AI composer textarea and send button now use clearer borders and spacing.

These are UI-only changes. No new AAB/APK was uploaded, no version code was
bumped, and no Play submission was made. Do not publish them as v4 until closed
testing completes or the user explicitly approves a new upload.

## Website-only polish and transition gap — 2026-11-28

Whole-app website polish is now on `main`: shared premium button affordances
(`.soft-button`, `.icon-button`, `.pill-button`), stronger card shadows and
focus/hover states, clearer touch targets across Workout Detail, Home, Workouts,
History, Records, Weekly Plan, Profile, Insights, Health, and the app chrome.

Other website-only improvements:

- Workout Player now inserts a fixed **15-second transition break** when moving
  to a different exercise. Same-exercise rest is unchanged. The break can be
  paused and skipped, uses a dedicated countdown so rest controls cannot alter
  it, announces the next exercise once, and commits the pending set through one
  guarded path so timer/button races cannot double-advance. Restart clears it.
  A pure `DEFAULT_TRANSITION_SECONDS` helper and test cover the timing rule.
- Uttar AI suggestions are grouped by the selected mode, prefill the composer
  instead of sending immediately, explain save/apply consequences, use an
  in-panel New chat confirmation, and state the "check with a clinician" limit.
- Login uses the shared Google button with retry guidance; the demo link says
  "No account needed, nothing saved". Demo previews keep a compact sign-in CTA.
- Run import is now explicitly **Review → Confirm**: files are parsed on-device,
  the first 8 rows are labelled as a preview, unsupported files and parser
  errors get clearer messages, and nothing is saved until confirmation.
- Profile export opens a confirmation summary and shows collection progress;
  all-time totals are labelled. Admin Analytics distinguishes "No data yet"
  from "Unavailable" and adds denominators/hints to aggregate cards.

Second website-only pass on 2026-11-28:

- Typed workout durations now mean **time left on the clock**. `secondsLeftFromInput`
  is a pure helper with tests; the player and interactive demo both apply `0:45`
  as 45 seconds remaining instead of subtracting 45 from the exercise target.
- The interactive demo player gained a Time mode with the same input, Apply
  button, countdown, and `0:45` semantics as the full player.
- The run tracker has a close button on idle, active and summary screens. A
  running or finished run asks before exit so unsaved progress is not lost, then
  returns to the referring screen (or Home for a direct visit). No run is started.
- Navigation is now a floating rounded rail on desktop and a floating rounded bar
  on mobile, with translucent surfaces instead of an attached white bar. Tabs
  start near the top on desktop and are vertically centered on mobile; inactive
  tiles get visible surfaces so buttons read as buttons.
- Profile has one **Customization** card containing Theme and Accent. Accent
  is local-only: `Neutral ink` (default) or `Blueprint`, one primary blue plus a
  quiet slate support tone. Cards, borders and body copy stay neutral; public
  `/` and `/demo` keep the neutral preview while signed-in app pages use the
  saved preset. The inline boot script and CSP hash were updated together.

All of this is website-only. The installed closed-test build stays at version
code 3 until an explicit v4 upload is approved. Deployed web changes also do
not change the native bundle already on testers' phones.

Important: internal-test users are not eligible for closed testing until they opt
out of internal testing. Adding them to the Google Group or giving them the closed
link is not enough; each tester must use their own Google Account and accept the
closed-test opt-in. Reddit recruits count if they join the group, opt in through
Play, install v3, and stay opted in. Recruit 15–16 rather than exactly 12 so a
dropout does not break the 14-day run.

v2 remains live on internal testing as **Fixed Google sign-in 1.0** (version code 2).
The version code was bumped to 3 for closed testing because Play rejects a reused
version code.

Do not start v3 feature work until closed testing passes:

- Closed-test release and Google Group tester change are both live
- Testers join the group, opt in, sign in with Google, and can use the app
- Workout, food, run import, AI, and Profile → Advanced data tools work
- No blocking crashes or ANRs

## Uttar AI native fix — 2026-11-27

A closed tester reported “I could not reach the AI coach. Check your connection
and try again.” Root cause was CORS, not the tester's connection: the Capacitor
Android WebView origin is `https://localhost`, while the AI Worker's
`ALLOWED_ORIGINS` only had the web origins. The missing
`Access-Control-Allow-Origin` made `fetch` fail before authentication.

Fix: added `https://localhost` and `capacitor://localhost` to
`worker/wrangler.toml` and redeployed `xfit-ai-proxy` with explicit approval.
Verified by OPTIONS and POST checks that all three origins now receive the correct
CORS header. This is server-side only: no APK/AAB rebuild, upload, or Play review.
Existing native installs should start working immediately. Form Check image
requests benefit from the same fix. The reporting tester confirmed Uttar AI
works after the redeploy, with no reinstall or app update.

## Open QA item: Pixel 10a tester report

An internal tester using the Play internal link reported:

- “Doesn’t let you log in”
- “Blocks out everything on the top left and right corners”

Status: **lower risk / still awaiting screenshot**.

- Play Console confirms v2 is Active / Latest release / version code 2; v1 is Inactive.
- Local emulator sign-in passed with the final APK.
- A second internal tester initially could not sign in, then succeeded after retrying / following the checklist. They were able to sign in and use the app.
- BrowserStack sign-in failure was explained by no Google credential on the remote device; its corner overlays are BrowserStack UI, not the app.
- If the Pixel tester was on v1, updating should resolve it.
- If on v2 with a Google account signed in and still failing, screenshot + device details are needed before any code change.

Do not rebuild or publish in response to this report until it is confirmed.

## Reddit demo feedback — 2026-11-27

Feedback from a Reddit reader after viewing the public demo:

1. **Mobile `/demo` order:** the app frame started far below the explainer text on phones.
   - Fixed: app frame / feature preview now comes first on small screens; explainer moves below it. Desktop order is unchanged.
2. **AI preview mismatch:** copy said “plain language,” but only preset questions were available and the composer looked typeable.
   - Fixed: intro and sidebar say you can type your own question in the signed-in app; the demo composer now reads “Type your own questions in the full app.”
3. **Share preview:** `og:image` was the small square app icon.
   - Fixed: added `public/og-image.png` (1200×630 product screenshot) and updated Open Graph / Twitter card meta tags.

These were public-web-only changes. The later version 3 native build for closed
testing was made separately.

## Protected with Play review — 2026-11-27

Current Play Console status is **Good protection**.

- Automatic protection: **1/1 active**. Kept on; it requires `minSdkVersion >= 24`,
  which the app already has.
- Play Store protection: **6/7 active**. The one off setting is “Prevent installs on
  risky devices / Store listing device checks.” Leave it off during closed testing
  so rooted devices, emulators, and unusual test devices are not blocked. Revisit
  before production.
- Play Integrity API: **0/7 active / not integrated**. Defer. It needs native
  integration, a Cloud project, server-side token verification, and another release.
  There is no payment or high-risk server flow that needs it right now.
- Play Billing protection: **0/4 active**. Not applicable; the app has no purchases,
  subscriptions, or paid AI quota.
- Automatic-protection monitoring shows no data because there are no production
  installs yet. That is expected.

Revisit this page before production, not during closed testing.

## Competitive lens: Critique AI

Why people like it:

- All-in-one daily plan, physique check-ins, food scanning, mindset challenges
- Fast routine generation and automated tracking

Why people criticize it:

- Hard paywall, aggressive subscription screens, difficult cancellation
- Generic or repetitive AI that ignores real context
- Superficial features and fake-feeling community
- Cannot see real movement, form, or hidden injuries

Uttar's wedge:

- Free tier; Uttar AI free for now
- Public `/demo` before sign-in; no forced paywall
- Stable native Google sign-in
- Clean, calm UI with static cosmic/alabaster themes
- Form Check, demo/body-map visibility, tempo cues
- Grounded in the user's own logged data

## Post-closed-test release sequence — confirmed 2026-11-28

Do not change the live v3 build while the 14-day clock is running. After the test
passes and production access is approved, release in this order:

1. **v4 — bundle the current `main` fixes**
   - Tester-reported contrast and AI prompt density fixes.
   - Whole-app accent/navigation/safe-area/scroll polish and COPPA age gate.
   - One-screen adaptive workout player, compact controls, transition break,
     vector Jump Squats demo, and duration source-of-truth fixes.
   - Opt-in voice rep counting and the centred pre-workout header.
   - Refresh store screenshots from clean test data and update release notes.
   - Review Play Data Safety for the browser speech recognizer: the app does not
     record, store, or transmit audio/transcripts, but the microphone use should
     be described honestly if Play asks.

2. **Next native release — Today’s Focus + data-grounded Uttar AI**
   - One home card with suggested workout, macro target, small habit, and AI tip.
   - Uttar AI references actual logged sets, reps, calories, streaks, and runs.
   - No paywall, quota, subscription, or upgrade UI.
   - Website-only preview already on `main`: Home coach card, “Why this workout?”,
     post-workout debrief, plain-English Insights summary, and Uttar AI next-action
     buttons. These use counts/aggregates, have deterministic fallbacks, and do not
     write data. They are not bundled into a native release until explicit approval.
   - Today’s Focus is now website-only too: workout, macro target, small habit and
     AI tip in one dismissible card. It returns when the underlying state changes.
     Native release prep lives in `docs/NATIVE_RELEASE_CHECKLIST.md`; Data Safety,
     DMCA agent, and tester-nudge drafts are prepared but not submitted.
   - Second website-only batch: approval-gated weekly-plan adjustment, adaptive
     in-player cues, My Goals suggestions, shorter-workout and similar-session
     comparisons, Uttar AI prefill from page buttons, typed meal amounts and
     AI-read meal preview, count-only run-import check, manual readiness with
     stress, and explicit-capture form tips.
   - Weekly plan, goals, and meals still require a final tap before any save.
     Form frames are sent only after Capture and are not retained. AI analytics
     stay limited to request modes and count-only events; no prompts, food
     names, file contents, or raw check-in values are recorded.

3. **Then — Google Health Connect — shipped 1.2.0/1.3.0, device-scoped in 1.6.0**
   - Android-only; do not claim Apple Health support.
   - Explicit opt-in, read-only, on-device first.
   - Show the user’s own steps/workouts/sleep trends in Health/Insights.
   - No raw health values in Firestore or admin analytics.
   - Update Data Safety before shipping, and replace the current planned-support
     note under **Connect a Fitness Device** only when the feature is real.

4. **Focus Mode V1 — shipped in 1.5.0 (vc11)**
   - Entry point: `Profile → Focus Mode`.
   - Manual in-app check-in gate plus camera rep completion; emergency
     calling, the dialer, Settings, the launcher and Uttar itself are never
     blocked. Android app locking uses Usage Access + overlay + a foreground
     service, with a 10-second hold to end a session.

5. **Later — Focus Mode V2 / camera verification — camera reps shipped in 1.5.0**
   - Android OS-level app lock is live (Usage Access + overlay + foreground
     service) after Play policy/permission review. Emergency calling stays
     reachable.
   - iOS Screen Time/Shield only after Family Controls entitlement approval;
     shield extension cannot run the camera, so it deep-links back to Uttar.
   - Camera reps are explicit opt-in, on-device only: no uploaded or stored
     frames. Only derived unlock events and rep counts may be stored.
   - Keep a cooldown/emergency escape hatch so injury or urgency never traps the
     user.

6. **v6 — opt-in XP, leaderboard, and richer Insights**
   - Shipped in 1.4.0 (social/XP), 1.5.0 (Focus) and 1.6.0/vc12 (groups,
     consistency challenges, private progress check-ins, device-scoped
     Health Connect). Insights range filter and muscle-group body map remain
     open.
   - Workout XP is awarded server-side from successful log writes only; manual
     stats never earn XP. Steps earn 1 XP per 1,000 (max 20).

Google Health Connect and OS-level Focus Mode are deliberately **not** in v4.

## Queued fixes and additions — v4 / first release after closed testing

Do not add these to the live closed-test build; any native change needs a new
version code, upload, and review. Land these with the first post-test release:

1. **Fix Apply time calculation**
   - Typing a duration such as `0:45` or `:30` and tapping **Apply** must set the
     interval to that exact value.
   - Stop subtracting entered or elapsed seconds from a 60-second or elapsed
     baseline. No leftover offsets.

2. **Opt-in voice rep counting**
   - Mic chip appears in the camera-count slot for reps exercises without camera
     counting; default Off and explicit opt-in.
   - Shows what it heard, stops on pause/exercise change/set completion/leave,
     and keeps plus/minus as fallback.

3. **Strict spoken reps**
   - Only the exact next number advances **REPS DONE**; wrong or skipped numbers
     are ignored.
   - Browser Web Speech API only, set to English numbers; no native plugin.
   - The app does not record, store, or upload audio/transcripts. Unsupported
     browsers show a disabled chip.

4. **Fix workout duration mismatch**
   - Source of truth is the exercise list plus device-local overrides; shared
     helpers keep cards, detail, player, and logged minutes aligned.
   - `Core Crusher` is 5 minutes, not 25; device-local
     `xfit_durations_*` / `xfit_total_duration_*` overrides remain honored.

Google Health Connect and the OS-level app-lock version of Activity Unlock remain
later-stage work. Health Connect follows the first post-test release; Focus Mode
starts with manual in-app check-ins, and OS-level locking is evaluated only after
Play policy/permission review.

## Parked v3 priorities

Ranked by impact, effort, and risk.

1. **Today's Focus dashboard**
   - One home card combining suggested workout, macro target, one small habit, and one AI tip.
   - Removes “what should I do today?” friction without cluttering the UI.

2. **Data-grounded Uttar AI**
   - Reference actual logged sets, reps, calories, streaks, and recent runs.
   - Example: “Last session you hit 15 reps at 25 lb — try 2×12 with a slower tempo today.”
   - Directly counters the generic/repetitive AI complaint.

3. **Private progress check-ins**
   - Progress photos, body measurements, strength trends.
   - No public ratings and no fake social proof.

4. **Consistency challenges**
   - 7-day / 30-day streaks based on real actions: 3 workouts/week, protein target, run logged.
   - Reward effort, not vanity metrics.

5. **Faster logging**
   - Barcode scanner and **photo food logging** are both shipped on the website.
     Photo logging is free and ungated: the optional AI only names visible foods,
     every item is matched to the local database, and the user reviews amounts
     before logging. No photo is stored. A paid tier is **not** part of the
     current product and must not be added without an explicit policy change.
   - Keep quick-add actions clean and secondary tools tucked away.

6. **Focus Mode / app locker**
   - Desired end state (user clarification): `Profile → Focus Mode` → turn on,
     choose activity and reps → all other apps on the phone are locked. Opening a
     locked app presents the Uttar gate; completing the chosen activity unlocks it.
     Focus Mode can be turned off again from Profile.
   - First implementation remains the in-app gate: opening Uttar requires a
     completed check-in. Android OS-level app locking is the goal but deferred: it
     needs overlay/usage-access/foreground-service permissions and Play policy
     review. Keep manual check-in fallback and exempt emergency calling.

7. **Health Connect integration**
   - Opt-in only, read-only, on-device first.
   - Show the user's own steps/workouts/sleep trends inside Uttar.
   - No raw health values in Firestore or admin analytics.
   - Update Data Safety declaration before shipping.
   - When Health Connect is live on the Insights/Health page, remove the current
     “Health Connect and Apple Health support is planned but not available yet…
     log your stats manually…” note under **Connect a Fitness Device** and replace
     it with accurate availability copy. Do not claim Apple Health support.

8. **Real community / accountability circles**
   - Only if users ask for it.
   - No fake activity or seeded social proof.

9. **Monetization**
   - Last, after retention is proven.
   - No upfront gate, upgrade screens, quotas, or subscription pressure before value is clear.

### Post-launch freemium option — noted 2026-12-06 (not approved, not started)

The current product promise remains free AI with no paywall, quota, subscription,
or upgrade UI. The following is a future option only, to revisit after Play
production access and retention data. Do not implement gates, checkout,
entitlements, or wording changes from this note without explicit approval.

- **Launch free first.** Keep Uttar AI free with a generous fair-use cap, caching,
  and Google Cloud budget alerts. Enabling paid Google AI billing is an operating
  cost, not a user-facing plan.
- **Measure before pricing.** Collect D7/D30 retention, AI usage per active user,
  failure/rate-limit rates, and willingness to pay before setting a price.
- **Pro must offer real value.** If a Pro tier is added later (v6+), lead with
  advanced coaching, deeper analytics, integrations, and priority features.
  Higher AI limits are a bonus, not the only benefit.
- **Keep the free tier useful.** Do not wall Focus Mode, food logging, or other
  core flows behind an abrupt upgrade screen.
- **Use soft limits.** Warn around 80% of the allowance, then slow or restrict AI
  rather than hard-stopping someone mid-task.
- **Grandfather early users.** Closed testers and launch supporters should not be
  charged for the free promise they helped test.
- **Per-user allowance is an app-level decision.** The current 10 requests/minute
  limiter is not a durable quota. A real plan needs per-user counters, a
  plan/entitlement field, server-side checks in the Worker, and restore, cancel,
  and refund handling.
- **Android subscriptions use Google Play Billing** with server-side receipt
  validation. Account for Play's revenue share (roughly 15–30%) and payout lag.
  Never promise unlimited AI; use a fair-use cap.
- **Keep public wording accurate.** If this ever changes, update Privacy, Play
  Data Safety, tester copy, and Changelog so they no longer claim there is no
  paid plan.

### Planned Pro scope (added 2026-12-12, not approved, not started)

If a Pro tier is ever added, the planned scope is:

- **Higher AI usage.** Pro includes higher AI usage: each user gets their
  share of AI features for free with a small limit.
- **Pro-only AI features.**
  - Food logging with a picture (photo analysis).
  - More AI cards on the screens: some cards are on the current/free set,
    more are Pro-only.
  - Anything that uses up AI (any feature that consumes AI usage beyond the
    free share) is Pro-only.
- The free/current tier keeps the core AI features (chat, Form Check AI tips,
  meal-text AI parsing, and the current set of AI cards) and still has no
  paywall, quota, ads, IAP, or subscription UI.

## Beginner first-run setup — v5 candidate (closed-tester feedback, 2026-12-03)

A closed tester confirmed that v4 looks and works better, but said a beginner
does not know where to start or what to do. The current `Onboarding.jsx` already
asks for numeric goals, experience level, preferred workout types, session
length and shows a five-card tour. The gap is not missing questions — it is that
the setup reads like a form and does not produce one obvious first action.

Recommended guided flow:

- Rename the experience **“Set up your plan” / “Get started”**. Make it skippable
  and editable later from Profile / Insights.
- **Step 1 — Goal in plain language:** visual cards such as “Get stronger,”
  “Build muscle,” “Lose fat,” “Feel fitter,” “Move better,” mapped to the
  existing `fitness_goal` and numeric goal fields.
- **Step 2 — Experience level:** keep the existing beginner / intermediate /
  advanced choice.
- **Step 3 — Time and days:** ask how many days per week and session length.
  Use a deterministic rule first: place sessions on sensible days, add rest
  days, and size each session from saved session minutes.
- **Step 4 — Personal fit:** optional equipment, injuries/limitations and
  preferred training types. Uttar AI may propose a custom week, but the plan is
  shown for **review and explicit Apply** only; nothing is saved automatically.
- **Finish on Home:** land on a clear “Today” card plus a “Review your week”
  prompt so the first action is obvious.
- Keep Uttar AI free: no paywall, quota, subscription or upgrade UI.
- Do not send raw health values, food names, prompts, message content, dates,
  document IDs or file contents into AI calls or analytics. Use counts,
  aggregates and buckets only.

This can be designed and implemented as website-only work after v4 review, but
it should ship in the native v5 bundle after production access approval. Do not
add it to the already-published v4 release.

## v6 — opt-in leaderboard, XP, and richer Insights (shipped across 1.4.0–1.6.0)

**Implementation plan drafted 2026-12-12:** `docs/IMPLEMENTATION_PLAN_SOCIAL_FOCUS.md`
renumbers this work to 1.4.0 social (versionCode 10) + 1.5.0 Focus Mode V2 Android
(versionCode 11), sequenced behind the `config/social` kill switch with the
`SOCIAL_READINESS.md` gates retained as production-shipping gates. No backend,
rules deploy, or native upload is authorized by the plan alone.

Approved as a **v6** idea on 2026-12-01. Do not start it in v4, and do not ship
the social layer in v5. v5 should only lay groundwork: Health Connect,
server-side XP event model, a hidden opt-in flag, muscle-group aggregation, and
the Insights range filter. The full feature below lands in v6 after Health
Connect and Focus Mode V1 are stable.

Website groundwork landed 2026-12-04 (surface only, no backend):
- Profile health-source choice (Apple Health / Google Health / both) persists in
  device storage and in the user's `health_sources` profile field.
- One-time health notification after onboarding (no permanent Home card) plus
  the onboarding and leaderboard prompts. Turning the leaderboard on now
  requires a connected health source, since step-based XP needs one.
- Focus Mode V1 in-app page (`/focus`) with on-device camera rep counting,
  dropdowns for camera-countable movements and rep targets, automatic
  completion at the target, honest copy, emergency note and an off switch. No
  manual +/- path, and no OS-level locking yet; the fixed movement list is what
  a future native build can match.
- Rank preview additions: friend-code placeholder, league/percentile framing,
  and block/report/profile-visibility placeholders.
- `docs/XP_MODEL_SPEC.md` server-side XP event spec and
  `docs/NATIVE_RELEASE_CHECKLIST.md` v5 plan (code 5 / 1.2.0).

### Navigation change

- Home top-right now has the user’s profile picture/avatar beside the Goals tracker
  button. Tapping the avatar opens Profile as a full-screen sheet over the current
  tab, with an X at the top-left that returns to the tab. The `/profile` route stays
  real so deep links, Android back and AI actions keep working.
- The Goals button sits to the left of the avatar; both are minimum 44px tap targets
  with safe-area padding.
- Profile was removed from the bottom nav and desktop sidebar, freeing a slot for the
  opt-in Rank tab.
- Rank tab appears only after the user opts in; Profile moves to a Home avatar.
- Stats range filter and muscle-group body map ship in Insights.

### Opt-in and leaderboard scope

- Website-only groundwork landed 2026-12-04: a default-off
  `leaderboard_opt_in` field in Profile, a conditional animated Rank tab, a
  real `/ranks` route, and a local Friends/Global preview that writes nothing.
- The Rank preview now includes a friend-code placeholder, league/percentile
  framing (no raw global top-100), and disabled block/report placeholders, all
  local-only. No fake users, no seeded activity.
- Leaderboard is **off by default**. No Rank tab, no prompts, no social proof
  until the user explicitly turns it on from Profile.
- Step-based XP (manual entries never earn XP) requires a connected health source:
  Apple Health (HealthKit, iOS) or Google Health (Health Connect, Android).
- Profile shows separate Connect options for Apple Health and Google Health so
  users can choose one or both. First-run setup and the leaderboard join point
  users to “Connect Apple Health or Google Health”.
- Cross-source bridging (Apple Health on Android via a third-party bridge into
  Google Health) is planned; manual health logging never earns leaderboard XP.
- When enabled, Rank appears in the bottom nav. When disabled, it disappears.
- Two scopes: **Friends** and **Global**.
  - Friends is the primary experience and ships first.
  - Global is opt-in, uses display name/avatar only, and should use leagues or
    percentile bands instead of a raw worldwide top-100 that discourages new
    users.
- Friend discovery must not use real names or email search. Use a unique
  `@username` or friend code, opt-in discoverability, mutual accept, block, and
  report.
- Groups are a later sub-feature. If added, include creator controls, member
  removal, invite codes, and moderation/reporting from day one.
- No fake activity, seeded users, or fabricated social proof.

### XP and anti-cheating

- XP and levels are computed **server-side** from trusted events, never from
  client-submitted totals.
- Only successful workout log writes earn XP. Short fragments under 10 seconds
  remain invalid, matching the existing completed-workout rule.
- Full workout completion gets the most XP. Partial completion gets reduced XP
  scaled by logged sets/time versus target. Abandoned sessions get little or
  none.
- Add server-side sanity rules: duration thresholds, exercise signature/mode
  consistency, timestamp sanity, and per-user rate limits so spam cannot farm XP.
- Manual step, calorie, weight, sleep, food, and check-in values **never** earn
  leaderboard XP.
- Step/activity XP becomes eligible only after Health Connect verifies it, with
  explicit permission and aggregated/bucketed data. No raw health values go to
  Firestore, admin analytics, or Uttar AI prompts.
- Keep Uttar AI free: no paywall, quota, subscription, or upgrade UI tied to XP.

### Insights upgrades

- Add a Stats range filter with at least: **All time / Today / This week / This
  month**. Keep the label explicit so users know what window they are viewing.
  Home's “This week” continues to reset Sunday local midnight and must not be
  relabelled as a rolling seven days.
- Add a **body map** section: a clean human anatomy illustration that highlights
  muscle groups trained in the selected range.
- Body map data must come from exercise-level primary/secondary muscle metadata
  already attached to logged workouts. Aggregate by muscle group and count only;
  do not expose raw health values.
- If an exercise lacks muscle metadata, show it as “Other” rather than guessing.

### Privacy, safety, and release gates

- COPPA age gate remains before signup/social features.
- Profile visibility is opt-in; no public default profile.
- Block/report and the ability to turn the whole leaderboard off must be present
  before Friends ships.
- Update Play Data Safety before shipping any social graph or Health Connect XP.
- No Firestore rules changes or deploy without explicit approval.
- No native build/upload, Play review, closed-testing change, or production
  rollout for this work without explicit approval.
- No raw health values, prompts, message content, food names, file contents,
  dates, or document IDs in analytics or Uttar AI prompts.

## Activity Unlock / Focus Mode — future research notes

Parked for the later OS-level version of Focus Mode. Not in v3 scope. A local
`ios/` Capacitor target now exists for iPhone testing only; it is not submitted
to TestFlight or the App Store. Xcode 27.2 is active, CocoaPods is installed, the
deployment target is iOS 15, and the Debug simulator build passes. Device install
still needs an Apple signing team and a trusted connected iPhone. Native Google
sign-in also needs the Firebase iOS app's `GoogleService-Info.plist` and reversed
client ID URL scheme; until then, use demo mode/local testing. See `IOS.md`.

### Desired end state

1. User turns on `Profile → Focus Mode`.
2. User chooses an activity and target, e.g. 20 push-ups.
3. User chooses which distracting apps/categories are locked; Phone, Messages,
   emergency services, and Uttar itself stay reachable.
4. Opening a locked app shows the system/Apple shield or Android gate with
   “Do your activity to unlock.”
5. User completes the chosen activity in Uttar or through the permitted camera
   flow.
6. The app unlocks, optionally for a temporary window before the shield returns.
7. User can turn Focus Mode off again from `Profile`.

### Camera + rep counting

- Camera use is explicit opt-in only, with manual check-in always available.
- Frames are processed on-device; no frames are uploaded or stored.
- No raw camera/health data goes into Firestore, analytics, or admin views. Only
  derived rep counts/unlock events are kept.
- Countable reps: push-ups, squats, sit-ups, jumping jacks, burpees.
- Planks and similar holds use a timer/hold check, not a rep count.
- Burpees need more forgiving state-machine logic than simple joint-angle reps.

### Staging

- **V1:** in-app/manual check-in gate. UI must be honest that other apps are not
  system-locked yet.
- **V2 Android:** OS-level lock after Play policy/permission review; camera
  verification remains opt-in.
- **V2 iOS:** Screen Time APIs and Shield extensions; shield → Uttar → verify →
  unlock. The camera cannot run inside Apple's shield extension.

### iOS implementation path (when an iOS app exists)

1. **Entitlements and targets:** add Family Controls capability to the app and
   Screen Time extensions (`com.apple.developer.family-controls`). Development
   can use the capability; TestFlight/App Store distribution requires Apple's
   entitlement request. Add an App Group/shared container for the saved
   `FamilyActivitySelection`, Focus Mode state, and unlock window.
2. **Authorize and choose apps:** call
   `AuthorizationCenter.shared.requestAuthorization(for: .individual)` and
   present `FamilyActivityPicker`. iOS returns opaque `ApplicationToken` values;
   the app does not learn the specific chosen apps from the picker.
3. **Apply the shield:** put the saved tokens into a named
   `ManagedSettingsStore().shield.applications`. iOS enforces the shield at the
   OS level; up to 50 application tokens can be shielded at once.
4. **ShieldConfiguration extension:** show a static Uttar-branded gate:
   “Focus Mode Active,” “Complete 20 push-ups to unlock,” and a primary button
   like “Start Push-Ups.” This extension is sandboxed: no live camera, no network
   calls, no custom full-screen app UI.
5. **ShieldAction extension:** handle the button tap. On iOS 26.5+, Apple
   documents `ShieldActionResponse.openParentalControlsApp` for returning the
   user to Uttar. On earlier versions there is no documented direct
   parent-app-open API; use a local notification/deep link or tell the user to
   open Uttar. Do not rely on private APIs.
6. **Verify in Uttar:** V1 uses a manual completed check-in. V2 may use on-device
   `VNDetectHumanBodyPoseRequest` or MediaPipe. Only after the target is met,
   clear that named store's shield (or set `shield.applications = nil`). A
   `DeviceActivity` schedule can reapply it after a temporary unlock window.
7. **Token/QA caveats:** treat tokens as re-creatable; handle unknown tokens with
   a generic shield and re-prompt the user to reselect apps. Record a demo video
   for App Review explaining that Screen Time is used only for user-initiated
   fitness/self-control gating.

Uttar guardrails when this is eventually built:

- Camera use must be explicit opt-in with a clear explanation.
- Pose detection and frame processing stay on-device; no video upload and no stored frames.
- Only derived unlock events and rep counts may be stored; no raw health values in Firestore or admin analytics.
- Show honest permission prompts; do not present OS-level locking as a normal in-app feature.
- Include an emergency escape hatch/cooldown so injury or urgency never traps the user.
- Validate Play policy and Accessibility/overlay permissions before Android implementation.
- Keep a simple manual check-in fallback for users who do not want camera access.

## Explicit non-goals for now

- No paywall, subscription, quota, or upgrade UI/endpoints for Uttar AI
- No silent health reads; explicit permission required
- No raw health values in analytics/admin views
- No OS-level app locking in v3
- No camera-based rep verification in v3; Focus Mode starts with manual check-ins
- No fake community activity
- No Firestore rules changes or deploy without explicit approval
- No additional Play review, closed testing rollout, or production rollout without explicit approval

## Next action

The closed-test release and Google Group tester change are both live. Recruit enough new testers to reach at least 12 opted in (15–16 is safer). Each tester must join the group, opt in through the closed-test link, install/update to version code 3, actually use the app, and stay opted in for 14 continuous days. Internal testers must opt out of internal testing first. Website polish and voice counting are committed to `main` and deploy automatically; do not bundle them into a native v4 or submit to Play without explicit approval. The confirmed post-test order is in the release sequence section above: v4 first, then Today’s Focus plus data-grounded Uttar AI, then Health Connect, then manual Focus Mode, then OS-level/camera Focus Mode. A local `ios/` target now exists and opens in Xcode, but nothing has been submitted to TestFlight/App Store and no Android/Play action has been started.
