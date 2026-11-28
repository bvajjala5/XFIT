# iOS local testing

The browser app and installable PWA remain the primary product. This folder adds
a local Capacitor iOS target so the current app can be tested on an iPhone. It is
**not** submitted to TestFlight or the App Store.

## Current state

- Xcode 27.2 (27B52) is active.
- CocoaPods 1.17.0 is installed via Homebrew.
- Local iOS target: `ios/App/App.xcworkspace`.
- Bundle ID: `com.uttar.fitness` (same app ID as Android).
- Minimum deployment target: iOS 15 (Xcode 27.2 no longer supports iOS 14 pods).
- Web assets are bundled locally from `dist`; no `server.url` is used.
- Uses the UIKit scene lifecycle for Xcode 27 / iOS 27 runtime compatibility.
- Debug simulator build passes and launches in an iPhone 17 simulator.

## Commands

```bash
npm run cap:sync:ios   # build web assets, copy to iOS, pod install
npm run cap:open:ios   # open ios/App/App.xcworkspace in Xcode
```

## Test on a physical iPhone

1. Open `ios/App/App.xcworkspace` in Xcode.
2. In **Signing & Capabilities**, select your Apple ID/team. A free personal
   team works for local device installs.
3. Connect the iPhone by USB and trust this computer on the device.
4. Select the iPhone as the run destination and press Run.
5. If Google sign-in fails, use demo mode until the Firebase iOS setup below is
   complete.

## TestFlight status

TestFlight is not the current path. It requires a paid Apple Developer Program
membership, an App Store Connect record, distribution certificates/profiles, and
an uploaded archive. This Mac currently has no installed signing identities, and
the user chose direct USB installation with a free Apple ID for now.

Direct install still does not submit anything to TestFlight, App Review, or the
App Store.

## Native Google sign-in setup (still pending)

The Google pod is included in `ios/App/Podfile`, but native Google sign-in needs
Firebase iOS configuration:

1. Register an iOS app with bundle ID `com.uttar.fitness` in the Firebase console
   for project `xfit-723dd`.
2. Download `GoogleService-Info.plist` and add it to
   `ios/App/App/GoogleService-Info.plist`, ensuring it is targeted to the `App`
   target.
3. Add the `REVERSED_CLIENT_ID` value from that plist as a custom URL scheme in
   the `App` target's **Info → URL Types**.

Until that is done, the app can still be installed for UI testing, but native
Google sign-in should not be expected to work.

## Guardrails

- No TestFlight upload, App Store submission, or production release.
- No Android rebuild, `versionCode` bump, AAB upload, or Play submission.
- No Firestore rules change.
- No Screen Time / Family Controls entitlement work yet; Focus Mode OS locking
  remains a later, separately approved phase.
- Camera and Health Connect remain future work with explicit opt-in.
