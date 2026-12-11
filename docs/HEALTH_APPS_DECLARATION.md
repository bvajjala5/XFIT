# Health apps declaration — submission pack

**Status: COMPLETED in Play Console and marked Actioned (verified 2026-12-09).**

The existing declaration selects **Activity and fitness** and **Nutrition and weight management**. No Health Connect data types are declared because v4 requests no health permissions.

Keep this file as the v5 preparation pack. When the v5 build adds Health Connect, update the declaration using the answers and justification below, and list every data type still used.

The Health apps declaration is required on **every track**, including closed testing, even for apps that request no Health Connect permissions. It is separate from Data safety and is reviewed on its own timeline.

> The current v4 build requests **no** health permissions. `android/app/src/main/AndroidManifest.xml` contains only camera, fine/coarse location, and internet. Do not request Health Connect access until the v5 build actually reads it.

## 1. Where to submit

Play Console → **Policy and programs → App content → Health apps**.

Answer the form for the build you are shipping, not for a future plan.

## 2. Answers for v4 (ship this now)

| Question | Answer |
| --- | --- |
| Does the app provide health features? | **Yes** — fitness and nutrition tracking, workout logging, body weight, water and sleep entries |
| Categories | Select the fitness/wellness categories that apply (workout/activity tracking, nutrition, sleep or weight tracking). Do **not** select clinical, medical, or disease-management categories. |
| Does the app use Health Connect? | **No** — v4 has no Health Connect permissions and reads no health data |
| Medical claims | **No** — the app is a general fitness tool, not a medical device |

The app does let users *choose* Apple Health or Google Health as a future source. That choice is only stored as a preference today; it does not read data. Answer "No" to Health Connect use until the v5 build is live.

## 3. Answers when v5 ships (steps only)

| Item | Answer |
| --- | --- |
| Health Connect | **Yes** |
| Data types requested | **Steps (read only)** |
| Write access | **No** |
| Other data types | **None** — do not request heart rate, sleep, weight, calories, distance, or exercise sessions through Health Connect in the first release |
| Use case | Fitness and coaching |

Request the minimum. Each additional type adds review time and a new justification. Active calories can be added later if the app actually uses them; adding a type later requires updating this declaration.

## 4. Justification text — copy/paste

> Uttar Fitness reads the user's daily step count from Health Connect to show their activity in the app and to calculate step-based XP in the opt-in Rank preview. Step data is read only after the user explicitly connects Google Health and grants permission. The app requests read-only access to steps and no other Health Connect data type. Steps are not sold, not used for advertising, and not shared with third parties. Users can disconnect at any time in Profile → Health data, and deleting the account removes synced step data from our servers.

## 5. In-app rationale screen — copy/paste

This screen must appear **before** the Health Connect permission dialog, with the privacy policy link visible. Health Connect's own documentation requires the rationale activity.

> **Connect Google Health**
>
> Uttar Fitness reads your step count from Health Connect to show your daily activity and calculate step-based XP.
>
> - We read steps only, and only after you approve.
> - We never write to Health Connect.
> - We never read in the background.
> - You can disconnect at any time in Profile → Health data.
>
> [Privacy policy](https://xfit-bpe.pages.dev/privacy)

## 6. Build requirements for v5 (do not add before approval)

Implementation plan, plugin choice, data contract and test matrix: `docs/V5_HEALTH_CONNECT_PLAN.md`.

When the v5 build is prepared:

1. Add only `android.permission.health.READ_STEPS` to `AndroidManifest.xml`.
2. Add a rationale activity that handles `androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE` and links to the privacy policy.
3. Keep the manifest permissions exactly equal to the data types declared in Console.
4. Keep read-only: no `WRITE_*` permissions.
5. Handle the "Health Connect not installed" case on Android 13 and below.
6. Ask for permission on first use only; never at app launch.
7. Re-test on Android 13 (separate Health Connect app) and Android 14+ (built in).

Do not add these permissions to a build that is going to the production track before the declaration is approved.

## 7. Alignment checklist

- [ ] Privacy policy at `https://xfit-bpe.pages.dev/privacy` now has a **Health and Fitness Data** section.
- [ ] Data safety form matches the build: no health data collected automatically today; steps read after permission in v5.
- [ ] No medical, diagnostic, treatment, or cure claims in the listing or app.
- [ ] App access instructions completed (see `docs/PLAY_REVIEW_ACCESS.md`).
- [ ] Health apps declaration submitted for the build actually being released.
- [ ] If v5 adds a data type, update the declaration and list every type still used.

## 8. Do not

- Do not create a second Play developer account to work around an account-switcher problem.
- Do not request Health Connect types "for later".
- Do not ship a build with health permissions before the declaration is approved.
- Do not put test-account passwords in the repo, chat, or docs.
