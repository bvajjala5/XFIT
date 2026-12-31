# Play release notes — 1.6.3 (versionCode 15)

Paste into Play Console → Closed testing (Alpha) → Release notes (WhatsApp field, ≤500 chars):

```
Uttar AI now builds workouts and weekly plans in one chat, tailored to the equipment you actually have, and can answer questions about your Free/Pro plan and remaining daily credits. Profile now shows your plan, daily allowance and Pro end date, with a gold crown for Pro members. Gifts arrive as a friendly popup and in notifications. Improved daily check-in, a clearer 7-day readiness chart, smoother sheets, and fixes for offline startup and clearing notifications.
```

Character count: ~440 (within Play's 500-char limit).

Notes for the release (not for the store field):
- All changes since 1.6.2/vc14 are web/worker code already live in production (website + AI worker + Firestore rules); this build packages current `main` into Android. No native/permission changes.
- Uttar Pro is not purchasable in this build: the paywall is a clearly-labelled coming-soon screen ($4.99/month planned, auto-renews until cancelled once billing launches) whose only action is emailing for a free 30-day gift. Do not add billing links or prices beyond the disclosed planned price.
- AI global budget is currently calibrated to the free-tier Gemini quota (400/day free, 500/day Pro ceiling). Raise `AI_GLOBAL_DAILY_LIMIT` in `worker/wrangler.toml` and redeploy the worker if/when Gemini billing is enabled.
