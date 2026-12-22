## ADDED Requirements

### Requirement: The iOS shell handles every effect of the core

The shell's effect switch in `CoreShell.perform` SHALL name every case of the core's `Effect`, including the new `Prefs` effect, and SHALL have no `default` case, so the app does not compile when a core effect has no handler. Because the `Prefs` handler uses `UserDefaults`, the app's privacy manifest `Pi/PrivacyInfo.xcprivacy` SHALL declare the API category `NSPrivacyAccessedAPICategoryUserDefaults` with the reason `CA92.1`, as App Store Connect requires.

#### Scenario: The app builds with a handler for every core effect and declares its UserDefaults use

- **WHEN** the iOS app and its core are built from the command line, with the Swift types generated from the core
- **THEN** the build succeeds, so `CoreShell.perform` has a case for `prefs` and for every other effect of the core
- **AND** `apps/ios/Pi/Shell/CoreShell.swift` has no `default:` in the switch of `perform`
- **AND** `apps/ios/Pi/PrivacyInfo.xcprivacy` lists, in `NSPrivacyAccessedAPITypes`, the type `NSPrivacyAccessedAPICategoryUserDefaults` with the reason `CA92.1`, and keeps its file timestamp entry
- **Verified by:** `node apps/ios/scripts/ios.mjs build && ! awk '/func perform\(_ effect: Effect/,/^    }$/' apps/ios/Pi/Shell/CoreShell.swift | grep -q 'default:' && node apps/ios/scripts/check-privacy-manifest.mjs`
