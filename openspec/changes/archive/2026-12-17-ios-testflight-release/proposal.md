## Why

From this point the rest of the iOS epic (TASK-360) is driven from the user's iPhone. That needs a signed build of the iOS app on the phone through TestFlight, the hosted relay on current code, and a desktop build with phone access on the user's Mac. Today the repository has no release command for the iOS app, and a release build cannot even compile or pass App Store Connect validation. This is TASK-360.10.

## What Changes

- **Release command.** `pnpm ios:testflight` (`node apps/ios/scripts/ios.mjs testflight`) starts the Xcode Cloud workflow named by id in `apps/ios/xcode-cloud.json` through the App Store Connect API, waits for it, and fails unless the build lands in TestFlight internal testing. Xcode Cloud builds, signs and uploads, and owns the build numbers. This is the user's choice of 2026-12-16 and follows their ragetetris project. It replaces the local archive and upload of the first design.
- **Xcode Cloud setup.** A committed `apps/ios/Pi.xcworkspace` points at the generated project. `apps/ios/ci_scripts/ci_post_clone.sh` installs xcodegen, node and Rust, builds the Rust core and its bindings, and generates the project through the new `ios.mjs generate`. The user made the workflow in Xcode. Every push to `jk` builds and goes to TestFlight; any branch can be built by hand.
- **Status check.** `node apps/ios/scripts/ios.mjs testflight-status` reads App Store Connect (read only) and fails unless the workflow has the agreed settings and the newest successful `TestFlight` run built the current app code and its build is available to internal testers.
- **Release build fixes.** The Release configuration signs with a new `Pi/PiRelease.entitlements` that sets the App Attest environment to `production`. Debug keeps `development`. The app gets an app icon, the supported orientations, a privacy manifest for the file timestamp API that the Rust core links, and `ITSAppUsesNonExemptEncryption` false, as in the user's other apps. One SwiftUI getter is rewritten because the Swift 6.4 optimizer crashes on it in Release.
- **Desktop build stamp.** `pnpm --filter @pi-gui/desktop package:dir` writes the git commit into the app's `Info.plist` as `PiGuiCommit`. A check finds the running pi-gui app and fails unless it has the phone addon and was built from the current desktop code.
- **Docs.** `apps/ios/README.md` lists every signing item and key and where it lives, the export compliance setting, and the dogfood setup. A test checks the list and that no key material is in the repository.
- **Confirmation.** The user's confirmation from the phone (install, pair over mobile data, follow, steer, answer a card) is recorded in the TASK-360.10 notes, and a check fails until it is there.
- **Relay.** No change. The hosted relay already runs the current relay code (checked during design). The existing deployed-run scenario of the `relay` capability guards it.

Not changing: app features, the relay protocol, desktop phone-access behaviour. No GitHub CI.

## Capabilities

### New Capabilities

- `dogfood-release`: the Xcode Cloud TestFlight release command and its App Store Connect check, the desktop build stamp and its check, the signing docs, and the recorded confirmation from the phone.

### Modified Capabilities

- `ios-app`: the signing requirement. Release signs with the production App Attest environment, Debug keeps development.

## Impact

- `apps/ios/project.yml`, `apps/ios/Pi/PiRelease.entitlements` (new), `apps/ios/Pi/Assets.xcassets` (new), `apps/ios/Pi/PrivacyInfo.xcprivacy` (new), `apps/ios/Pi/Views/PairView.swift`.
- `apps/ios/scripts/ios.mjs` (`testflight`, `testflight-status`, `signing`), `apps/ios/scripts/release-docs.test.mjs` (new), `apps/ios/README.md`.
- `apps/desktop/package.json` (`package:dir`), `apps/desktop/scripts/check-running-build.mjs` (new).
- Root `package.json` (`ios:testflight`, and the new test in `test:guards`).
- `apps/ios/Pi.xcworkspace` (new), `apps/ios/ci_scripts/ci_post_clone.sh` (new), `.gitignore`.
- App Store Connect: an existing encryption declaration `76f822d9-7101-4c1a-a5a8-ca120617619a`, left untouched; an Xcode Cloud product and workflow `13315CBD-54EA-4612-9EC8-2FF66DF0D090`, and the builds it uploads.
