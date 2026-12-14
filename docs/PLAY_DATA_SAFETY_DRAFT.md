# Play Data Safety draft — review before submitting

This is a working draft grounded in the current code. It is **not** submitted anywhere. Review it against the live Play Console form before making any change.

## What the app collects

- **Account info:** Google account name, email address, and profile photo used for sign-in and display.
- **App content the user creates:** workout logs, custom workouts, nutrition logs and food corrections, goals, run imports, and check-ins. A community report is sent only as an anonymous reason count (`community_report_submitted` with a fixed `reason` bucket); the reported workout and the reporting user are not stored.
- **Age band:** a simple 13+ confirmation stored only in device `localStorage`; it is never sent to Firestore or analytics.
- **AI text the user sends:** chat prompts and messages are sent to Google Gemini to generate a reply.
- **Camera stills and food photos:** only when the user explicitly taps Capture in Form Check or chooses/takes a photo in food logging. The image is sent to Google Gemini for form tips or food identification and is not retained by Uttar Fitness. There is no automatic or periodic camera analysis.
- **Voice input:** optional browser speech recognition for rep counting. Uttar Fitness does not record, store, or transmit audio or transcripts. The microphone is off until the user taps the voice chip.

## What is not collected automatically

- **Health apps declaration:** required on every track, including closed testing, even with no Health Connect permissions. The current build requests none. The 1.2.0 build will request six Insights types, read only. Active calories stay manual. See `docs/HEALTH_APPS_DECLARATION.md`.

- No silent health reads. Google Health (Health Connect, Android) and Apple Health (HealthKit, iOS) sync is **not shipped** yet. The website shows Connect options and stores the user's chosen sources, but no health data is read until the native 1.2.0 app asks for explicit permission.
- When native health sync ships it stays opt-in, read-only, on-device, and limited to the source the user chose (Apple Health, Google Health, or both).
- No raw health values, prompts, food names, file contents, dates, or document IDs in analytics.
- No session replay, keystroke capture, advertising tracking, or marketing email list.
- No automatic writes from Uttar AI suggestions. Suggestions are read-only until the user reviews and taps Apply/Accept/Add to Log.
- No payment, subscription, quota, or checkout flow. Uttar AI is free.

## How data is used

- To provide workouts, tracking, progress views, imported runs, nutrition logging, and optional AI coaching.
- To show the user their own data back to them.
- To send explicit user requests to Google Gemini.

## Analytics wording

Anonymous daily counts and small categorical buckets are stored for feature use, such as workout starts, AI request modes, check-ins, form-check captures, and food-photo parse success/failure (never the photo, food names, or amounts). They never include raw health values, message content, food names, file contents, or identifiers.

## Third parties

- Google Firebase — authentication and app data storage
- Google Gemini AI — chat, grounded insights, meal parsing, food-photo identification, run-import note, and explicit form-check stills
- USDA FoodData Central — bundled food database
- Open Food Facts — only when the user searches packaged foods

## Contact and legal

- Privacy policy: in-app `/privacy` page
- Support email: `bhanu.charan.vajjala@gmail.com`
- DMCA notice text is in the privacy policy; agent registration still needs legal/business details and payment.

## Suggested Play answers

- **Data collected:** App activity, App info/performance, Account info, User content, Photos and videos (only explicit form-check stills and food photos the user chooses), Voice or sound audio (only optional browser recognition, not retained).
- **Data shared:** User content and account info are processed by service providers (Firebase, Gemini) for core features.
- **Data not collected:** precise location, contacts, SMS, call logs, browsing history, advertising identifiers.
- **Encryption in transit:** Yes.
- **Deletion:** User can delete the account and data from Profile. If they cannot access the app, they can email `bhanu.charan.vajjala@gmail.com` from the account email; the privacy policy explains both paths.

---

## 1.2.0 delta — Health Connect metrics (applied 2026-12-12)

Verified in Play Console on 2026-12-12: the live Data safety declaration already lists **Health info**
and **Fitness info** as **collected, optional, not shared**, purpose **app functionality /
personalization**. That matches the 1.2.0 build, so **no Data safety edit was needed**; the form was
left as-is and the 1.2.0 release was submitted with it. The table below remains the reference.

| Form item | Current (1.1.x) | 1.2.0 (Health Connect) |
| --- | --- | --- |
| Health data collected | No | **Yes** — daily values for steps, distance, heart rate (latest), sleep duration, blood oxygen, weight |
| Health data shared | No | **No** |
| Purpose | — | App functionality: Insights display and XP eligibility |
| Optional? | — | **Yes** — app works fully without connecting; each type can be declined |
| Read or write | — | **Read only** |
| Not requested | — | Resting heart rate, sleep quality, blood pressure, blood glucose, body temperature, height, body fat %, basal metabolic rate, exercise sessions |
| Encrypted in transit | Yes | Yes |
| Deletion | Account deletion | Account deletion; disconnecting removes health-sourced values for the last 30 days |

Wording to use if the form asks how health data is used:

> Health data is read from Health Connect only after the user connects Google Health and grants
> read-only permission, and only for the types they allow. It is stored as one value per type per
> day, used to display Insights and determine XP eligibility, and is never sold or shared. The app
> never writes to Health Connect and never reads in the background. Users can disconnect at any time
> and delete their account in-app.

Also update before upload:
- [ ] `docs/HEALTH_APPS_DECLARATION.md` §3 answers changed to "uses Health Connect: Yes" with all six types.
- [ ] Privacy policy section 5 already covers health sync, read-only access, and disconnect.
- [ ] Reviewer notes explain that health sync is optional and not needed to reach the app.

---

## 1.4.0 delta — Leaderboards/social (verified 2026-12-13, no form edit needed)

Walked the live form end-to-end (steps 1–5, including the store-listing
preview) against the vc10 build and the Worker's public projection
(`profiles/{uid}`: handle, avatarUrl, xpTotal, level, streakDays, weekXp,
league — visible to signed-in users only, per `firestore.rules`).

| Leaderboard field | Play data type (already declared) | Live answers |
| --- | --- | --- |
| Handle, friend code, Firebase uid | Personal info → **User IDs** | Collected, optional; App functionality / Analytics / Account management |
| Avatar (`avatarUrl` from the Google profile photo) | Photos and videos → **Photos** | Collected, optional; App functionality / Account management |
| Join/leave, league views, friend requests | App activity → **App interactions**, **Other user-generated content** | Collected (interactions), optional (UGC); App functionality / Personalization |
| XP total, level, streak, weekly league | App activity (derived totals) from the already-declared **Health info / Fitness info** | Collected, optional, **not shared**; App functionality / Personalization |

Why no edit:

- Play's preview wording for *shared* is “shared with other companies or
  organizations”. Data shown to **other users inside our own service**
  (no third-party recipient) is *collected*, not shared — and the form
  already says “No data shared with third parties”, which stays true.
- No raw health values, email, food logs or AI messages are ever exposed
  (privacy policy §12); only coarse totals (XP/streak/league) are.
- Joining is opt-in and leaving deletes the public profile, handle and
  friend code, matching the existing “optional” declarations.
- The form's Save button stayed disabled throughout the walkthrough, so
  the declaration was left byte-for-byte as-is (last edited 2026-11-25).

### Content rating (re-checked 2026-12-13)

The current IARC rating (submitted 2026-11-25) already reports interactive
elements **Users Interact** and **User Content Sharing — users or
user-generated content can be reported** (from the earlier community
workshop). Leaderboards add no new content categories, so the existing
Everyone / PEGI 3 / USK All ages ratings stand; no new questionnaire was
submitted.

### Enablement + abuse test (2026-12-13)

- `config/social.enabled` flipped `false → true` (allowlist preserved) via
  Firestore REST `updateMask`; read-back verified.
- Throwaway non-allowlisted account passed join/award/leave plus abuse
  checks (reserved handle, duplicate join, award replay, future-dated log,
  taken handle, award-after-leave). The test account and all its data were
  deleted and verified gone. Details: `docs/PLAY_RELEASE_NOTES_1.4.0.md`.


---

## 1.6.0 delta — Groups, challenges, progress check-ins (drafted 2026-12-13, not submitted)

| New field | Play data type (already declared) | Live answers |
| --- | --- | --- |
| Progress check-ins: weight, waist/chest/arms/thighs, optional progress photo, note | Health info / Fitness info; Photos and videos → **Photos** | Collected, optional, **not shared**; App functionality / Personalization |
| Group name, group code, member handles | Personal info → **User IDs**; Other user-generated content | Collected, optional, **not shared**; App functionality |
| Challenge type, target, dates, per-member score | App activity → **App interactions**; Fitness info (derived totals) | Collected, optional, **not shared**; App functionality / Personalization |

Why no new data category is needed:

- Progress check-ins are stored only in `users/{uid}/progressCheckins` and the
  rules allow the owner alone to read them. Photos are compressed on-device
  before upload; no Cloud Storage bucket is used. Each check-in can be deleted
  in-app and account deletion removes the whole subcollection.
- Group and challenge docs are readable only by members
  (`memberUids.hasAny([uid])`) and are server-written. Challenge scores are
  derived from saved workouts and `health_connect`-sourced steps; manual
  entries are excluded. No raw health values or photos leave the account.
- Data shown to other opted-in users inside the app is *collected*, not
  *shared with third parties*; the existing "No data shared with third
  parties" answer stays accurate.

Before upload:
- [ ] Re-walk the live Data safety form and confirm the existing Health info,
      Fitness info, Photos, User IDs and App interactions declarations cover
      these fields (they did for 1.2.0/1.4.0).
- [ ] Privacy policy §2, §5 and §13 updated (done in code).
- [ ] Content rating needs no change: groups add no new interactive category
      beyond the already-declared Users Interact / UGC reporting.
