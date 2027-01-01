# Play release notes — 1.6.21 (versionCode 33)

Paste into Play Console → Closed testing → Release notes (≤500 chars):

```
Uttar Pro subscriptions are now available on Android via Google Play (cancel anytime in Play). This build fixes Play purchase verification and includes Google Play billing library support, plus earlier improvements: XP bonuses shown clearly (+15 daily habits, +25 weekly challenges, +50 group consistency challenges, server-verified, 100 XP daily cap) and faster, optimized Android code.
```

Character count: 400 (within Play's 500-char limit).

Note: 1.6.21 replaces the 1.6.19/vc31 build because vc31 called the wrong Worker host for purchase verification. It also silently refreshes Play purchases on app start so renewals and restores update the server entitlement.
