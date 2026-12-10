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

- **Health apps declaration:** required on every track, including closed testing, even with no Health Connect permissions. The current build requests none. v5 will request **steps only**, read-only. See `docs/HEALTH_APPS_DECLARATION.md`.

- No silent health reads. Google Health (Health Connect, Android) and Apple Health (HealthKit, iOS) sync is **not shipped** yet. The website shows Connect options and stores the user's chosen sources, but no health data is read until the native v5 app asks for explicit permission.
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
