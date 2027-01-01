# Uttar Pro payments — current state and plan

Status 2026-12-31: Android Google Play subscription billing is implemented,
deployed to the Worker, and verified end-to-end with a license-tester test
purchase on a sideloaded 1.6.20 build. Web/Stripe checkout is still pending.

## Product

- Product ID: `uttar_pro_monthly` (constant `PRO_PRODUCT_ID`, worker + client)
- Base plan: `monthly-auto` (monthly auto-renewing, active in Play Console)
- Price: $4.99 USD/month (Play price point; paywall copy uses Play's localized price)
- Entitlement: 500 AI credits/day while active (same pool gifts grant)

## Console setup (owner, Play Console)

1. **Payments profile**: Monetize → Payments profile. Complete identity
   verification and bank/tax details before real payouts (deferred).
2. **Service account for Play Developer API**: Google Cloud project
   `xfit-723dd` service account with Play Console access; JSON key stored
   ONLY as the Cloudflare Worker secret `GOOGLE_PLAY_SA_KEY`. Never commit it.
3. **Subscription product**: `uttar_pro_monthly` with active base plan
   `monthly-auto` at $4.99 USD/month. Grace period 7 days, account hold
   calculated automatically.
4. **License testers**: Settings → License testing. Test accounts (email list
   or Google Group) can make free test purchases, including on sideloaded
   builds. On a test device, remove any signed-out Google account so Play
   Billing picks the license-tester account.
5. **Real-time developer notifications (later, optional v1.1)**: Pub/Sub topic
   + Worker endpoint to update renewals/cancels/refunds proactively. V1
   re-verifies on purchase/restore and reads the server-written doc on every
   AI request.

## App build (client)

- Capacitor Play Billing plugin (`UttarBillingPlugin.kt`, Billing Library 9.2.1)
  with `BILLING` permission.
- Purchase flow: query product → launch billing flow with
  `obfuscatedAccountId = firebaseUid` → on success POST purchase token to the
  Worker verify endpoint → Worker calls Play Developer API
  `purchases.subscriptionsv2.get`, validates package/product/state/expiry,
  acknowledges the purchase server-side (best effort), and writes
  `users/{uid}/subscription/current` via Firestore REST.
- Restore/Purchases queries active subscriptions; restore sends each active
  token to the same verify endpoint.
- Paywall shows Subscribe with Play-provided localized price, Restore
  purchases, Manage subscription (opens Play subscriptions), and auto-renew
  disclosures. Android users never get sent to a website to pay.
- Client uses `VITE_AI_PROXY_URL` for Worker calls (`src/lib/playBilling.js`).

## Worker

- Endpoint: authenticated `POST /api/billing/play/verify` with body
  `{ purchaseToken, productId, packageName }`.
- Verifies with Play API using `GOOGLE_PLAY_SA_KEY`, hashes the purchase token
  for `billingTokens/{sha256}` replay binding, and atomically writes the
  subscription doc + token binding with optimistic concurrency.
- Subscription doc shape: `source: 'play_billing'`, `productId`,
  `packageName`, `subscriptionState`, `expiryTimeMs`, `entitled`,
  `linkedPurchaseToken`, `verifiedAtMs`, `uid`, `updatedAt`. Raw purchase
  token is NOT stored in the subscription doc.
- Entitled states: `SUBSCRIPTION_STATE_ACTIVE`, `SUBSCRIPTION_STATE_IN_GRACE_PERIOD`,
  and `SUBSCRIPTION_STATE_CANCELED` while `expiryTimeMs > now`.
- `resolveAiDailyLimit` joins the subscription doc; gift and paid coverage
  take the max end date.
- Account deletion on Android: the delete dialog warns that Google Play
  billing is not cancelled and requires acknowledging it (with an Open Google
  Play subscriptions button). Before deleting the Firebase uid the client calls
  authenticated `POST /api/billing/play/unbind`, which deletes that uid's
  `billingTokens/*` bindings so a future account on the same Google Play
  profile can restore the subscription. The daily orphan sweep is the backstop
  for bindings whose uid no longer exists. The Google Play subscription itself
  still must be cancelled by the user in Play Store.
- Stripe/web checkout will write the same server-only subscription doc; extend
  `worker/aiLimit.js` and `src/lib/proPlan.js` to accept `source: 'stripe'`.

## Testing checklist (closed track, license testers)

- [x] Buy with test card → Pro in app, crown + 500/day (verified 2026-12-31 on sideloaded 1.6.20 (1.6.21 adds automatic refresh on app start), license tester)
- [x] Worker verification writes server entitlement (Profile refreshed to Pro, ends 1 Jan 2027 for test purchase)
- [ ] Kill/restart app → restored, still Pro (no re-buy prompt)
- [ ] Restore purchases after reinstall
- [ ] Cancel (Play Store subs) → Pro until period end, then Free
- [ ] Expire (test-card fast expiry) → Free; re-subscribe works
- [ ] Declined/pending payment → no Pro, clear error copy
- [ ] Gift + paid overlap → coverage to the later end date
- [ ] Second device same account → Pro follows the account

## Deploy order remaining

1. Upload `1.6.21 / vc33` AAB to Play Console closed testing (replaces vc31,
   which called the wrong Worker host).
2. Finish license-tester checklist on the uploaded build.
3. Promote to production; complete payments profile bank/tax for real payouts.
4. Optionally add website Stripe Checkout/Portal + webhook writing the same
   subscription doc.
