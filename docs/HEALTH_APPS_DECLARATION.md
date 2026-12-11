# Health apps declaration — submission pack

**Status: COMPLETED in Play Console and marked Actioned (verified 2026-12-09).**

The existing declaration selects **Activity and fitness** and **Nutrition and weight management**. No Health Connect data types are declared because v4 requests no health permissions.

Keep this file as the **1.2.0** preparation pack. When the 1.2.0 build adds Health Connect, update the declaration using the answers and justification below, and list every data type still used.

The Health apps declaration is required on **every track**, including closed testing, even for apps that request no Health Connect permissions. It is separate from Data safety and is reviewed on its own timeline.

> The current build requests **no** health permissions. `android/app/src/main/AndroidManifest.xml` contains only camera, fine/coarse location, and internet. Do not request Health Connect access until the 1.2.0 build actually reads it.
>
> Release names are version codes now: **1.1.1** (`versionCode 5`) is the dialog fix, **1.2.0**
> (`versionCode 6`) is Health Connect, **1.3.0** (`versionCode 7`) is social. See
> `docs/HEALTH_CONNECT_PLAN.md` §1.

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

The app does let users *choose* Apple Health or Google Health as a future source. That choice is only stored as a preference today; it does not read data. Answer "No" to Health Connect use until the 1.2.0 build is live.

## 3. Answers when 1.2.0 ships (every Insights metric)

| Item | Answer |
| --- | --- |
| Health Connect | **Yes** |
| Data types requested | **Steps, Heart rate, Sleep, Oxygen saturation, Weight, Distance — all read only** |
| Write access | **No** |
| Other data types | **None** — do not request blood pressure, blood glucose, body temperature, height, body fat percentage, basal metabolic rate, or walking speed |
| Exercise sessions | **Not requested** (the plugin's workout query is iOS-only; Android has no equivalent in this release) |
| Use case | Fitness and coaching |

Every requested type is visible on the Insights screen, so each one has a direct user-facing reason.
Resting heart rate and sleep quality are **not** declared because they are not requested — they stay
manual.

Active calories are not requested: the plugin can only read total energy (basal + active), so the
Cal Burned card stays manual. If the reviewer pushes back on six types, fall back to the activity set
(Steps, Distance) in 1.2.0 and ship biometrics in 1.2.1. Same code, shorter permission list; see
`docs/HEALTH_CONNECT_PLAN.md` §12.

## 4. Justification text — copy/paste

> Uttar Fitness reads the user's daily health and activity data from Health Connect to show it on
> their Insights screen and to calculate XP in the opt-in Rank preview. We request read-only access
> to six types: steps, heart rate, sleep, oxygen saturation, weight, and distance. Each one is displayed in the app. Data is read only after the user explicitly connects
> Google Health and grants permission, and the user may decline any individual type. The app never
> writes to Health Connect, never reads in the background, and never sells or shares this data. Users
> can disconnect at any time in Profile → Health data, and deleting the account removes synced health
> data from our servers.

## 5. In-app rationale screen — copy/paste

This screen must appear **before** the Health Connect permission dialog, with the privacy policy link visible. Health Connect's own documentation requires the rationale activity.

> **Connect Google Health**
>
> Uttar Fitness reads these from Health Connect to show them on your Insights screen and to power the
> XP preview (nothing is saved until the leaderboard opens in 1.3.0):
>
> - Steps and distance
> - Sleep duration
> - Heart rate
> - Blood oxygen
> - Weight
>
> - Read only. We never write to Health Connect.
> - On your device until you connect. Never read in the background.
> - You can allow some and decline others.
> - You can disconnect at any time in Profile → Health data.
>
> [Privacy policy](https://xfit-bpe.pages.dev/privacy)

## 6. Build requirements for 1.2.0 (do not add before approval)

Implementation plan, plugin choice, data contract and test matrix: `docs/HEALTH_CONNECT_PLAN.md`.

When the 1.2.0 build is prepared:

1. Commit `android/healthfitness.config.json` with exactly the six types, plus
   `disableBackgroundJobs: true` and `disableReadHealthDataHistory: true`. Without this file the
   plugin hook declares **every** Health Connect permission at `cap:sync`.
2. Add the manifest guard test so the permission set cannot drift from this declaration.
3. Add a rationale activity that handles `androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE` and links to the privacy policy.
4. Keep the manifest permissions exactly equal to the data types declared in Console.
5. Keep read-only: no `WRITE_*` permissions.
6. Handle the "Health Connect not installed" case on Android 13 and below.
7. Ask for permission on first use only; never at app launch.
8. Re-test on Android 13 (separate Health Connect app) and Android 14+ (built in).

Do not add these permissions to a build that is going to the production track before the declaration is approved.

## 7. Alignment checklist

- [ ] Privacy policy at `https://xfit-bpe.pages.dev/privacy` now has a **Health and Fitness Data** section.
- [ ] Data safety form matches the build: no health data collected automatically today; the declared types are read after permission in 1.2.0.
- [ ] No medical, diagnostic, treatment, or cure claims in the listing or app.
- [ ] App access instructions completed (see `docs/PLAY_REVIEW_ACCESS.md`).
- [ ] Health apps declaration submitted for the build actually being released.
- [ ] If a later release adds a data type, update the declaration and list every type still used.

## 8. Do not

- Do not create a second Play developer account to work around an account-switcher problem.
- Do not request Health Connect types "for later".
- Do not ship a build with health permissions before the declaration is approved.
- Do not put test-account passwords in the repo, chat, or docs.
