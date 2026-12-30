# Android release checks

## Build and inspect locally

1. Install the locked dependencies with Node 22 or newer. Configure the production web environment, Android SDK, JDK 21 and the local signing configuration. Keep signing material out of Git.
2. From the repo root run `npm run build` and `npx cap sync android`. Check that the generated plugin projects include both Health integrations and InAppReview.
3. Run `cd android` and `./gradlew :app:bundleRelease`. Confirm `:app:minifyReleaseWithR8` ran or was up to date. Keep both minification and resource shrinking enabled. The R8 version must [support Kotlin 2.2 metadata](https://developer.android.com/build/kotlin-support).
4. Verify the signature, inspect the DEX files and check for the R8 map.

```sh
aab=app/build/outputs/bundle/release/app-release.aab
jarsigner -verify "$aab"
unzip -lv "$aab" | grep -E '/dex/classes[0-9]*\.dex|proguard\.map'
head -5 app/build/outputs/mapping/release/mapping.txt
unzip -p "$aab" base/assets/capacitor.plugins.json
```

Compare the sum of uncompressed DEX lengths with the previous bundle. Keep compressed sizes separate. In Android Studio APK Analyzer, inspect the DEX packages for the listed plugin classes, MainActivity, NavModePlugin, UttarFocusGuardPlugin and their exported methods. Save the exact mapping with the signed build.

Before rollout, smoke-test the signed build on a device. Check launch, sign-in, app resume, haptics, notification permission and scheduling, system bars, navigation mode, Focus guard and the review API. Check denial and opt-in paths for both health plugins using a test account. A review dialog is subject to Play eligibility.

## After an authorized Play upload

1. In [App bundle explorer](https://support.google.com/googleplay/android-developer/answer/9859372?hl=en), select the exact version code. Check delivery and optimization details and confirm a deobfuscation mapping is associated with that release. Review any warnings. If DEX totals are unavailable, use Downloads to get the same device configuration for both versions and compare `classes*.dex` in APK Analyzer, including any feature splits. Use the App size report for download and installed size comparisons.
2. Open [Android vitals memory reporting](https://support.google.com/googleplay/android-developer/answer/18852573) after the release has enough usage data. Filter to the version and compare the same device models, RAM tiers and Android versions with the previous release. Check the daily P90 and rolling seven-day trend for anonymous RSS plus swap and bitmap memory where available. Check crashes and ANRs alongside memory. Insufficient data is inconclusive.
3. A smaller DEX measures packaged code size. Runtime memory improvements require device measurements or Play telemetry.
