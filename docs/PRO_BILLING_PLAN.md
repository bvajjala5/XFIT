# Uttar Pro payments — plan (vc20)

Status 2026-12-17: entitlement plumbing landed (`subscription/current`
server doc joined in worker `aiLimit.js` + client `proPlan.js`, Firestore
rules lock the doc read-own/write-never). No purchase flow exists yet —
nothing is purchasable until every step below is done and tested.

## Product

- Product ID: `uttar_pro_monthly` (constant `PRO_PRODUCT_ID`, worker + client)
- Price: $4.99 USD/month, auto-renewing (Play price point; paywall copy matches)
- Entitlement: 500 AI credits/day while active (same pool gifts grant)

## Console setup (owner, Play Console — the long pole)

1. **Payments profile**: Monetize → Payments profile. Create/select the
   merchant account and complete identity verification (business/contact
   details, tax form). Verification can take days — start early.
2. **Service account for Play Developer API**: Google Cloud project
   `xfit-723dd` → create service account → grant Play Console access
   (Users & permissions → invite the SA → App permissions: *View financial
   data* / manage orders as needed for `purchases.subscriptionsv2.get`).
   Download the JSON key; store it ONLY as a Cloudflare Worker secret
   (`GOOGLE_PLAY_SA_KEY`). Never commit it.
3. **Subscription product**: Monetize → Products → Subscriptions →
   create `uttar_pro_monthly`, price $5.00 USD base (Play localises),
   auto-renew on, grace period + account-hold defaults OK for v1.
   Add the required subscription disclosures (name, price, billing
   period, auto-renew/cancel copy) — Play shows these at purchase too.
4. **License testers**: Settings → License testing. Add test Google
   accounts; use test cards (e.g. always-approves) to exercise flows.
5. **Real-time developer notifications (later, optional v1.1)**: a
   Pub/Sub topic + Cloudflare endpoint so renewals/cancels/refunds update
   `expiryTimeMs` proactively. V1 instead re-verifies on every AI call
   batch (entitlement read already happens per request via the doc; the
   verify endpoint refreshes the doc on app open / paywall visit).

## App build (client)

- Capacitor Play Billing plugin (evaluate maintained options at build
  time; needs `com.android.billingclient` + BILLING permission via plugin).
- Purchase flow: query product → launch billing flow with
  `obfuscatedAccountId = firebaseUid` → on success send purchaseToken to
  the worker verify endpoint → worker calls Play Developer API
  `purchases.subscriptionsv2.get`, checks `subscriptionState` +
  `expiryTime`, then acknowledgment must happen client-side within 3
  days (plugin handles) — verify endpoint writes
  `users/{uid}/subscription/current` =
  `{ source:'play_billing', productId, expiryTimeMs, autoRenewing, updatedAt }`.
- Restore purchases on login + when paywall opens; handle pending,
  cancelled (still entitled until expiry), expired, refunded states.
- Paywall: enable Subscribe with Play-provided localized price, add
  Restore button, legal lines (auto-renews, cancel anytime in Play Store
  subscriptions, terms/privacy links). Keep gift-email CTA only if still
  wanted post-launch (today: free gifts for testers; paid must go through
  Play Billing — never email a payment link).

## Worker

- New endpoint `POST /api/billing/verify` (auth required): body
  `{ purchaseToken }`. Verifies with Play API using the SA secret,
  writes the subscription doc via Firestore REST `commit`
  (create/update `users/{uid}/subscription/current`), returns the plan.
- `resolveAiDailyLimit` already joins the doc (landed): Pro while
  `expiryTimeMs > now`, gift coverage and paid coverage take the max end.
- Done 2026-12-31: Gemini billing enabled (AI Studio project
  `gen-lang-client-0675927259`), `AI_GLOBAL_DAILY_LIMIT` raised to 300/day
  (Pro +25%) in `worker/wrangler.toml` to fit the $5 starter budget, and website origins allowlisted. Still
  manual: verify the Google Cloud budget alert is set for the $5/month budget (or updated to match the $4.99 plan).

## Testing checklist (closed track, license testers)

- [ ] Buy with test card → Pro in app within a minute, crown + 500/day
- [ ] Kill/restart app → restored, still Pro (no re-buy prompt)
- [ ] Cancel (Play Store subs) → Pro until period end, then Free
- [ ] Expire (test-card fast expiry) → Free; re-subscribe works
- [ ] Declined/pending payment → no Pro, clear error copy
- [ ] Gift + paid overlap → coverage to the later end date
- [ ] Second device same account → Pro follows the account

## Deploy order at launch

1. Worker verify endpoint + rules (already committed) deployed.
2. AAB with billing plugin + paywall live to Closed testing.
3. License-tester pass (checklist above).
4. Publish to production (staged), then enable Gemini billing + raise cap.
