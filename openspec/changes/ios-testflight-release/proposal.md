## Why

From this point the rest of the iOS epic (TASK-360) is driven from the user's iPhone. That needs a signed build of the iOS app on the phone through TestFlight, the hosted relay on current code, and a desktop build with phone access on the user's Mac. Today the repository has no release command for the iOS app, and a release build cannot even compile or pass App Store Connect validation. This is TASK-360.10.

## What Changes

- **Release command.** `pnpm ios:testflight` (`node apps/ios/scripts/ios.mjs testflight`) archives the app in Release, signs it for team `FN5YR78T7X` with automatic cloud signing and the App Store Connect API key, and uploads it to TestFlight for the app record "PadPi" (app id `6848133447`). It reuses the approach of the user's ragetetris `tools/ios/testflight.sh`.
- **Status check.** `node apps/ios/scripts/ios.mjs testflight-status` reads App Store Connect (read only) and fails unless the newest build is processed, available to internal testers, and newer than the app's code.
- **Release build fixes.** The Release configuration signs with a new `Pi/PiRelease.entitlements` that sets the App Attest environment to `production`. Debug keeps `development`. The app gets an app icon, the supported orientations, a privacy manifest for the file timestamp API that the Rust core links, and the export compliance keys (`ITSAppUsesNonExemptEncryption` and `ITSEncryptionExportComplianceCode`). One SwiftUI getter is rewritten because the Swift 6.4 optimizer crashes on it in Release.
- **Desktop build stamp.** `pnpm --filter @pi-gui/desktop package:dir` writes the git commit into the app's `Info.plist` as `PiGuiCommit`. A check finds the running pi-gui app and fails unless it has the phone addon and was built from the current desktop code.
- **Docs.** `apps/ios/README.md` lists every signing item and key and where it lives, the export compliance answer, and the dogfood setup. A test checks the list and that no key material is in the repository.
- **Confirmation.** The user's confirmation from the phone (install, pair over mobile data, follow, steer, answer a card) is recorded in the TASK-360.10 notes, and a check fails until it is there.
- **Relay.** No change. The hosted relay already runs the current relay code (checked during design). The existing deployed-run scenario of the `relay` capability guards it.

Not changing: app features, the relay protocol, desktop phone-access behaviour. No CI and no Xcode Cloud.

## Capabilities

### New Capabilities

- `dogfood-release`: the TestFlight release command and its App Store Connect check, the desktop build stamp and its check, the signing docs, and the recorded confirmation from the phone.

### Modified Capabilities

- `ios-app`: the signing requirement. Release signs with the production App Attest environment, Debug keeps development.

## Impact

- `apps/ios/project.yml`, `apps/ios/Pi/PiRelease.entitlements` (new), `apps/ios/Pi/Assets.xcassets` (new), `apps/ios/Pi/PrivacyInfo.xcprivacy` (new), `apps/ios/Pi/Views/PairView.swift`.
- `apps/ios/scripts/ios.mjs` (`testflight`, `testflight-status`, `signing`), `apps/ios/scripts/release-docs.test.mjs` (new), `apps/ios/README.md`.
- `apps/desktop/package.json` (`package:dir`), `apps/desktop/scripts/check-running-build.mjs` (new).
- Root `package.json` (`ios:testflight`, and the new test in `test:guards`).
- App Store Connect: one app encryption declaration and uploaded builds. Apple: a cloud-managed Apple Distribution certificate and an App Store profile, both made by Xcode.
