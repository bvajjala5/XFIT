# Play reviewer access — setup pack

**Status: CONFIGURED in Play Console and marked Actioned (verified 2026-12-09).**

"Sign in details" is set to **restricted**, with one **Reviewer account** entry holding the username, password and instructions. The credentials are stored in Play Console only; they are not in this repo.

## Why this matters

App access is one of the most common causes of a rejected or stalled review. A reviewer who cannot get past the sign-in screen will reject the release and you lose days.

## 1. Create a dedicated review account

- Use a **new Google account** that is not your personal or Play Console account, for example `xfit.review@gmail.com`.
- Do not enable 2FA on it, or be ready to supply a current code if Google forces verification.
- Sign in to Uttar Fitness with it once on a real device and finish onboarding, so the account exists and is not flagged as brand new.
- Do not put the password in this repo, chat, or any doc. Enter it only in Play Console.

> If Google blocks the new account with "verify it's you" on the reviewer's device, the review will stall. Warming the account by signing in from a normal device a day or two before submission reduces that risk.

## 2. Add it in Play Console

Play Console → **Policy and programs → App content → App access** → **Manage** → **Add new instructions**.

| Field | Value |
| --- | --- |
| Name | Uttar Fitness review account |
| Username | the review Google account email |
| Password | the review account password (Console only) |
| Instructions | copy the block below |

## 3. Instructions text — copy/paste

> Uttar Fitness requires Google Sign-In. Tap "Continue with Google" and use the account above. If Google asks to verify the account, choose the simplest option and continue.
>
> No payment, promo code, or subscription is needed. Every feature is free.
>
> Suggested review path:
> 1. Home → Start a workout → complete a short session.
> 2. Nutrition → search a food or scan a barcode → add it.
> 3. Run → start and stop a short recording.
> 4. Profile → History, Personal Records, Export data.
> 5. Uttar AI → send one short question.
>
> Health Connect and Apple Health are **not** required for review and are not enabled in this build. If the app asks for camera or location, it is only for Form Check and run tracking; you can decline and still review the rest.
>
> To delete the account: Profile → Delete Account.

## 4. Before you submit

- [ ] Review account exists and can sign in to the app.
- [ ] Onboarding is already complete for that account (or the reviewer can complete it).
- [ ] Username and password are entered in Play Console only.
- [ ] Instructions mention that health sync is not required.
- [ ] Privacy policy URL works without signing in: `https://uttarfitness.pages.dev/privacy`.
- [ ] Deletion instructions field points to the privacy policy and support email.

## 5. Notes

- The reviewer tests the **installed APK**, not the website. Website changes do not reach the app until a new AAB.
- The public demo at `https://uttarfitness.pages.dev/demo` is a useful backup link, but it is not a substitute for the in-app review.
- If you change the review account password later, update Play Console the same day.
- Never reuse your Play Console owner account for review.
