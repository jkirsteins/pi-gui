# pi iOS app

A SwiftUI app (bundle id `me.kirsteins.pi`) that follows and steers pi-gui desktop threads. It holds no business logic. It draws the view model of the Rust core in `crates/pi-remote-core` and performs the core's effects: WebSocket (URLSession), secure storage (Keychain), timer and randomness.

## Tools

- Xcode with an iOS simulator runtime, and `xcodegen` (`brew install xcodegen`).
- `rustup`. `rust-toolchain.toml` pins the toolchain and rustup installs it on first use. The scripts add the `aarch64-apple-ios-sim` target and install `boltffi_cli` 0.32.1 into `target/tools` themselves.

## Commands

Run all of them from the repository root.

| Command                                                                                                                    | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `node apps/ios/scripts/ios.mjs build`                                                                                      | Regenerates `apps/ios/generated` (Swift types and the BoltFFI package of the core) and `apps/ios/Pi.xcodeproj`, then builds the app and its UI tests for the simulator. Writes `generated/Brand.xcconfig` (the home screen label, from `branding/brand.json`). Fails unless the app's `Info.plist` has the bundle id, the camera usage string and the brand name as `CFBundleDisplayName`.                                                                                                                               |
| `node apps/ios/scripts/ios.mjs prune-simulators`                                                                           | Deletes the test and screenshot simulators of worktrees that no longer exist.                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `node apps/ios/scripts/ios.mjs test [--no-build] [--only <Target/Class/test>] [--runtime <version>] [--env NAME=VALUE]...` | Builds (unless `--no-build`), reuses this worktree's simulator (named `pi-ios-test <worktree path>`, or `pi-ios-test@<version> <worktree path>` with `--runtime`, created and booted when missing), resets the app and the simulator's keychain, and runs the UI tests. The simulator stays for the next run. Without `--only` it skips `DesktopE2ETests`, which needs a real desktop. `--runtime 26.3` uses the installed iOS runtime with that version instead of the newest one. `--env` reaches the tests as `NAME`. |
| `node apps/ios/scripts/ios.mjs simulator [--runtime <version>]`                                                            | Makes sure that simulator exists and is booted, and prints its UDID.                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `node apps/ios/scripts/ios.mjs signing`                                                                                    | Generates the project and checks the signing settings of the three targets and `Pi/Pi.entitlements`. Exits 1 with the first difference.                                                                                                                                                                                                                                                                                                                                                                                  |
| `node apps/ios/scripts/ios.mjs record-app-attest --device <udid>`                                                          | Builds, signs, installs and launches the app on that iPhone only, makes a real App Attest attestation and two assertions, and writes `apps/relay/test/fixtures/app-attest.json`. Exits 3 when the phone is locked.                                                                                                                                                                                                                                                                                                       |
| `pnpm check:ios`                                                                                                           | Runs SwiftLint and swift-format over the app and the UI tests, without changing a file. See Guardrails.                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `node apps/ios/scripts/ios.mjs guardrails`                                                                                 | Checks the build settings below and proves, with probe files in a temporary copy, that a warning fails the build.                                                                                                                                                                                                                                                                                                                                                                                                        |

Output goes to `target/ios` (the build and test products) and `target/ios-guardrails`. `apps/ios/generated` and `apps/ios/Pi.xcodeproj` are generated and not committed.

## Guardrails

Nothing relies on a globally installed tool. The repository pins every tool, and the scripts never use a copy found on `PATH`.

### Compiler settings

The app and the UI tests build with Swift 6 (`SWIFT_VERSION 6.0`), complete strict concurrency checking, and warnings as errors (`SWIFT_TREAT_WARNINGS_AS_ERRORS`, `GCC_TREAT_WARNINGS_AS_ERRORS`) in every configuration. XCTest's main-actor warnings stay warnings under `-warnings-as-errors`, so `build` also fails on any `warning:` line for a Swift file under `Pi/` or `PiUITests/`.

Every UI test class must be `@MainActor`. Plain strings from the view model show with `Text(verbatim:)`.

### SwiftLint

SwiftLint 0.65.1 runs in strict mode with `apps/ios/.swiftlint.yml`. The release zip is pinned by its SHA-256 per platform: `portable_swiftlint.zip` on macOS and `swiftlint_linux_amd64.zip` on Linux x64. Other platforms are not supported. The lint fails when SwiftLint skips a rule, which happens when it cannot load SourceKit. Three layout rules are off because they reject what swift-format writes: `closure_parameter_position`, `opening_brace` and `trailing_comma`. All other default rules are on.

### swift-format

swift-format 604.0.0 checks the layout with `apps/ios/.swift-format` (4 spaces, line length 120, every other key written out). It has no release binary, so it is built once from the package in `apps/ios/tools/pi-ios-tools` (its `Package.resolved` pins every dependency by commit). The first build takes about 4 minutes.

### The tools cache

Both tools live outside the worktrees, so every worktree shares one copy: macOS uses `~/Library/Caches/pi-gui/tools`, and Linux uses `$XDG_CACHE_HOME/pi-gui/tools` or `~/.cache/pi-gui/tools`. `PI_GUI_TOOLS_DIR` overrides both. The scripts download or build what is missing and check the version before they use a tool.

### Rust toolchain

`rust-toolchain.toml` pins Rust 1.95.0 with rustfmt, clippy, the two iOS targets and the two Mac targets. rustup installs it on first use. Moving to a newer Rust is a deliberate change: set the new version in `rust-toolchain.toml` and the same version in `rust-version` of the root `Cargo.toml`, in one commit. A test fails when the two differ.

### Rust workspace lints

The root `Cargo.toml` has `[workspace.lints]`: `clippy::pedantic`, `unsafe_code` and `missing_docs` are denied, and every `allow` needs a `reason`. Every crate inherits them with `[lints] workspace = true`. A rule is never loosened for the workspace: an exception is an `allow` with a `reason` at its site.

### Commands

| Command           | What it runs                                                                                                                        |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm check:ios`  | SwiftLint (strict) and swift-format (lint, strict) over `Pi` and `PiUITests`. It exits non-zero on any finding and changes no file. |
| `pnpm check:rust` | `cargo fmt --check`, clippy with `--all-features` and warnings denied, and the tests of the Cargo workspace.                        |

### Git hooks

`pnpm install` installs a `pre-commit` and a `pre-push` hook into the hooks folder that all worktrees share. They hold no absolute path and run `scripts/git-hooks.mjs` of the checkout that commits or pushes.

- `pre-commit` formats the staged Swift and Rust files with the pinned formatters and stages the result. Unstaged parts of a partly staged file stay out of the commit, and nothing is stashed. Only SwiftLint and clippy findings block the commit. A commit with no Swift or Rust file starts no tool.
- `pre-push` runs `pnpm check:ios` when the pushed commits touch Swift and `pnpm check:rust` when they touch Rust. Both only read.

`git commit --no-verify` and `git push --no-verify` skip the hooks.

Known limit: `pre-commit` checks the working copy path before it writes the formatted file back, but the check and the write are not atomic, so a folder swapped for a symlink during the merge can redirect the write (TASK-410).

## Signing

Simulator builds are signed to run locally (`CODE_SIGN_IDENTITY=-`, no team). Unsigned builds cannot use the Keychain (error -34018). Nothing there registers an App ID or touches an Apple developer account.

The `Pi` target is signed for team `FN5YR78T7X` (automatic signing, bundle id `me.kirsteins.pi`) with two entitlements: App Attest (`com.apple.developer.devicecheck.appattest-environment`) and push (`aps-environment`). Debug sets both to `development` (`Pi/Pi.entitlements`), Release both to `production` (`Pi/PiRelease.entitlements`). The App ID `me.kirsteins.pi` has the Push Notifications capability, and Xcode Cloud's managed profile carries `aps-environment`, so no profile or certificate needs a manual change. `PiUITests` has no team, so no build registers another App ID. `node apps/ios/scripts/ios.mjs signing` checks all of this. Only `record-app-attest` signs for a real device, and only `Pi`. Never run it for any device but the one you name with `--device`.

## Pair the simulator

The simulator has no App Attest, so the core sends the development proof, which only a relay in development mode accepts. The hosted relay refuses it (close code 4445). Run a development relay and point the desktop at it:

1. `pnpm --filter @pi-gui/relay dev` (a relay on `ws://localhost:8787`).
2. In the desktop app, set the relay URL to `ws://localhost:8787` in `Settings -> Phone access`.
3. Pair as usual with the "Pair a phone" button.

Saved simulator pairings from before this change have no key. Pair again.

## Debug seams

Only in debug builds: `PI_TEST_LEGACY_PAIRING` (standard base64 of pairing bytes) saves a pairing in the app's own keychain group before the core starts, as builds before the shared group did, and with `PI_TEST_SEAMS=1` the label `test-pairing-group` shows the keychain group of the stored pairing; `PI_TEST_SCAN_RESULT` replaces the camera's result, and `PI_TEST_SEAMS=1` keeps the notification permission prompt away and shows a "Simulate network change" button that feeds the same handler as the real network monitor.

## Notification text and the shared keychain group

The desktop seals a notification's thread title and reason for the paired phone (`crates/pi-remote-protocol/src/notice.rs`), and the relay passes the sealed value to APNs with `mutable-content`. The `PiNotifications` Notification Service Extension (bundle id `me.kirsteins.pi.notifications`, team `FN5YR78T7X`) opens it with CryptoKit (`PiNotifications/NoticeOpener.swift`) and shows the title and reason. When it cannot open the value, the generic text stays and a tap still opens the thread.

The extension reads the pairing from the keychain group `$(AppIdentifierPrefix)me.kirsteins.pi.shared`, which both targets hold through their entitlements and the `PiKeychainGroup` Info.plist key. The app moves a pairing saved by an older build into that group the next time it loads it. Xcode Cloud's managed signing needs the App ID `me.kirsteins.pi.notifications`; if it is missing, register it through the App Store Connect API.

`simctl push` never runs a Notification Service Extension, so no simulator test sees the extension's text. Its logic is tested on a fixture the Rust tests pin (`PiUITests/Fixtures/sealed-notice.json`), and the real text is checked on a TestFlight build.

The notification tap test (`DesktopE2ETests.testNotificationTapOpensItsThread`, started by the Playwright test in `apps/desktop/tests/production/ios-app.spec.ts`) runs on the iOS 26.3 simulator (`--runtime 26.3`), because the iOS 27.0 simulator never shows the notification permission alert.

## Markdown cost

Assistant replies are parsed and highlighted in the Rust core (`pulldown-cmark`, `syntect`, `two-face`). The cost:

| Measure                                 | Value   |
| --------------------------------------- | ------- |
| Stripped iOS core before                | 1.22 MB |
| Stripped iOS core after                 | 3.12 MB |
| Added                                   | 1.90 MB |
| First render, 480-line TypeScript block | 70 ms   |

Measured on 2026-12-16, MacBook Pro (Apple M1 Max), with the commands below. MB means 10^6 bytes.

```sh
# size: build from base branch `jk` and from this branch, then strip a copy
IPHONEOS_DEPLOYMENT_TARGET=18.0 cargo build --release --locked -p pi-remote-core --target aarch64-apple-ios
cp target/aarch64-apple-ios/release/libpi_remote_core.dylib /tmp/core.dylib && strip -x /tmp/core.dylib && stat -f %z /tmp/core.dylib

# time: first render in a fresh release process, including the grammar load
cargo run --release --locked -p pi-remote-core --example markdown_cost
```

## Mermaid cost

Finished Mermaid fences in replies are drawn to PNG in the Rust core (`merman` with the Dagre layout and the bundled Inter font), with the repository's release profile: no LTO and no size profile. The cost:

| Measure                  | Value    |
| ------------------------ | -------- |
| Stripped iOS core before | 3.34 MB  |
| Stripped iOS core after  | 24.52 MB |
| Added                    | 21.18 MB |
| Added, `gzip -9`         | 9.26 MB  |

Measured on 2026-12-17, MacBook Pro (Apple M1 Max), with the commands below, before being the base branch `jk` and after being this change. MB means 10^6 bytes. Size tuning (LTO, a smaller optimisation level for dependencies) is TASK-360.51.

```sh
# size: build from base branch `jk` and from this branch, then strip a copy
IPHONEOS_DEPLOYMENT_TARGET=18.0 cargo build --release --locked -p pi-remote-core --target aarch64-apple-ios
cp target/aarch64-apple-ios/release/libpi_remote_core.dylib /tmp/core.dylib && strip -x /tmp/core.dylib && stat -f %z /tmp/core.dylib

# download size: the added bytes compress to
gzip -9 -c /tmp/core.dylib | wc -c
```

## TestFlight release

TestFlight builds come from Xcode Cloud, never from a local upload: Xcode Cloud owns the build numbers, and a local upload with its own number would block them. Three commands:

- `pnpm ios:testflight` starts the Xcode Cloud workflow named by its id in `apps/ios/xcode-cloud.json` on the pushed branch (the tree must be clean and `HEAD` pushed), waits for the cloud build, then waits until App Store Connect has processed the build and cleared it for internal testers.
- `node apps/ios/scripts/ios.mjs testflight-status` reads App Store Connect (read only) and fails unless the workflow has the agreed settings and the newest successful run is from the app's current code, processed and available to internal testers.
- `node apps/ios/scripts/ios.mjs generate` builds the Rust core, its bindings and `Pi.xcodeproj` (the same step Xcode Cloud runs after the clone).

What Xcode Cloud needs:

- The committed `Pi.xcworkspace`, which points at the generated, git-ignored `Pi.xcodeproj`. Xcode Cloud needs a container file in the repository.
- `ci_scripts/ci_post_clone.sh`: installs xcodegen, node and rustup when missing, then runs `ios.mjs generate`. It adds about 5 minutes to each cloud build.
- The Xcode Cloud workflow, made once by the user in Xcode (Product > Xcode Cloud > Create Workflow, app `Pi`). Commands find it only by its id in `xcode-cloud.json` (`13315CBD-54EA-4612-9EC8-2FF66DF0D090`); its name does not matter. Settings: start condition Branch Changes on `jk` only, so every push to jk builds and goes to TestFlight (this works once the workspace and `ci_scripts` are on `jk`); start condition Manual Start on any branch, so task branches build with `pnpm ios:testflight`; one action, Archive - iOS, scheme `Pi`, Deployment Preparation "TestFlight and App Store" (`APP_STORE_ELIGIBLE`; an internal-only build cannot be chosen for an App Store version, and an App Store eligible build still goes to the internal testers); post-action TestFlight Internal Testing for the group "Internal". `testflight` and `testflight-status` fail when the settings differ (the post-action is not readable through the API).
- App Store Connect's access to the GitHub repository `jkirsteins/pi-gui`, granted when the workflow is made.

| Item                                                                                                              | Where it lives                                                                            |
| ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| App Store Connect app record "PadPi", app id `6848133447`, bundle id `me.kirsteins.pi`                            | App Store Connect                                                                         |
| API key `3VV9UBJX9L`, issuer `7c4a2934-306b-4167-b087-30af3e9dea1c` (override with `ASC_KEY_ID`, `ASC_ISSUER_ID`) | `~/.appstoreconnect/private_keys/AuthKey_3VV9UBJX9L.p8`, never in the repository          |
| `Cloud Managed Apple Distribution` certificate                                                                    | Apple's cloud; Xcode Cloud signs with it; no local file                                   |
| App Store provisioning profile "iOS Team Store Provisioning Profile: me.kirsteins.pi"                             | Managed by Xcode Cloud                                                                    |
| Xcode Cloud workflow (id in `xcode-cloud.json`) and its access to GitHub `jkirsteins/pi-gui`                      | App Store Connect                                                                         |
| `Apple Development` certificate (Debug device builds, `record-app-attest`)                                        | The login keychain                                                                        |
| App Attest environment                                                                                            | `Pi/Pi.entitlements` (Debug, development), `PiRelease.entitlements` (Release, production) |
| Push (`aps-environment`): App ID capability Push Notifications; profile managed by Xcode Cloud                    | `Pi/Pi.entitlements` (Debug, development), `PiRelease.entitlements` (Release, production) |
| Export compliance: `ITSAppUsesNonExemptEncryption` false, as in the user's other apps                             | `project.yml`                                                                             |
| Privacy manifest (`C617.1` file timestamps, `CA92.1` app-only UserDefaults preferences)                           | `Pi/PrivacyInfo.xcprivacy`                                                                |

Upload errors show at `/v1/apps/6848133447/buildUploads`. The "Internal" beta group has access to every build.

An encryption declaration was filed earlier through the API: `76f822d9-7101-4c1a-a5a8-ca120617619a`. It is left untouched and the build does not use it.

The app icon is the desktop app's icon (`Pi/Assets.xcassets/AppIcon.appiconset/AppIcon.png`, 1024 x 1024, no alpha). The user approved it as the final icon on 2026-12-23. Replacing that file swaps it.

The Swift 6.4 optimizer (Xcode 27) crashes in Release on a `switch` over an optional inside a SwiftUI getter (`PairView.errorText`). The getter uses `guard let` instead.

### Dogfood setup

- Relay: `wss://pi-relay.kirsteins.me`. Check with the relay's deployed-run test and `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 5`.
- Desktop: `pnpm --filter @pi-gui/desktop package:dir` writes the commit into the app's `Info.plist` as `PiGuiCommit`. Swap the new app into `apps/desktop/release/mac-arm64/pi-gui.app` of the primary checkout with two renames (the old app becomes `pi-gui.app.previous`, kept for rollback), then quit and reopen pi-gui. `node apps/desktop/scripts/check-running-build.mjs` checks the running app. Turn on `Settings -> Phone access`.

## App Store release

The App Store text, the support and privacy URLs and the store id live in `branding/brand.json`, the one place for user-facing brand text. A new name there reaches the home screen label, the store text and the pages. Commands, run from the repository root:

| Command                                                  | What it does                                                                                                                                                                                                                                                    |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `node apps/ios/scripts/ios.mjs screenshots [--no-build]` | Runs only `PiUITests/StoreScreenshotTests/testCaptureStoreScreens` in demo mode on one reused simulator per display type and writes JPEGs to `target/store-screenshots/<display type>/`. Fails unless every file has the right name, size and no alpha channel. |
| `node apps/ios/scripts/store.mjs upload [--dry-run]`     | Makes the iOS version's listing match the brand file: text, URLs, category, age rating, content rights, price, availability, review notes and contact, screenshots and build. It writes only what differs and touches no macOS version.                         |
| `node apps/ios/scripts/store.mjs status`                 | Read only. Exits 0 only when nothing the API can read is missing and the version is not submitted. It always reminds that App Privacy is not readable.                                                                                                          |

The review contact is copied once, read only, from the App Store Connect review details of another app of the same account into `~/.appstoreconnect/review-contact.json` (mode 600, outside the repository). Its values are never printed. Without the file, `upload` leaves the contact alone and `status` names it as missing.

The user submits the version for review by hand in App Store Connect, and handles App Review and the release. No script submits, and `store.mjs` refuses every submission endpoint (`storeRequest`).

By-hand steps:

1. Only if App Store Connect refuses the API write of the Xcode Cloud workflow ("Deployment configured for unknown action"): Xcode > Product > Xcode Cloud > Manage Workflows > "TestFlight" > Archive - iOS > Deployment Preparation "TestFlight and App Store". Then run `pnpm ios:testflight` and `store.mjs upload`.
2. App Privacy in App Store Connect: enter the answers below and publish.
3. Submit for review, answer App Review and release (the release type is manual).

### App Privacy

The API cannot read or write App Privacy. Enter them by hand:

1. Do you or your third-party partners collect data from this app? Yes.
2. Data type: Identifiers > Device ID. No other type.
3. Purpose: App Functionality only.
4. Not linked to the user's identity.
5. No tracking.

Why: Apple counts data as collected when it leaves the device in a way that lets the developer keep it longer than needed to serve the request. Only the App Attest record is kept. It identifies one install of the app on one device, links to no person or account, and is used only for security.

| Data                                                                      | Where it goes                                                                                                                                 | Kept by the publisher?                  |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Prompts, replies, transcripts, cards, photos and files                    | Sealed with Noise end to end between the phone and the user's own Mac (`crates/pi-remote-protocol`); the relay forwards opaque frames         | No. The publisher cannot read them.     |
| Pairing keys, desktop key, relay URL                                      | Keychain on the phone                                                                                                                         | No (on device)                          |
| Preferences                                                               | `UserDefaults` key `pi.prefs` on the phone                                                                                                    | No (on device)                          |
| Push device token                                                         | Sent end to end encrypted to the user's Mac; the Mac sends it with each push request; the relay passes it to APNs and stores and logs nothing | No: used only to serve that one request |
| Notification text                                                         | The relay sends fixed generic text; the details are sealed for the phone and opened by the notification extension                             | No                                      |
| IP address, connection times                                              | Seen by Cloudflare while it carries the connection; the relay Worker logs nothing and Workers Logs and traces are off                         | No                                      |
| App Attest record: random phone id, key id, public key, assertion counter | Stored by the relay in the room's Durable Object while the phone is paired; deleted when the Mac revokes the phone                            | Yes                                     |
| Camera                                                                    | Scans the pairing code on the phone; photos are attachments (first row)                                                                       | No                                      |

`Pi/PrivacyInfo.xcprivacy` declares the same (`NSPrivacyCollectedDataTypeDeviceID`, not linked, no tracking, app functionality) and `check-privacy-manifest.mjs` requires it.

### Export compliance

`ITSAppUsesNonExemptEncryption` is `false` in `project.yml`, as in the user's other shipped apps (decided 2026-12-16). The encryption declaration `76f822d9-7101-4c1a-a5a8-ca120617619a` filed earlier is unused.

### App size

Read from `buildBundleFileSizes` of build 70 (the newest build when this was written; it is of the same app code), in MB (10^6 bytes). The App Store eligible build that `store.mjs` attaches replaces it once Xcode Cloud has made one; `store.mjs status` prints the size of the attached build.

| Date       | Build | Download, universal | Install, universal | Download, iPhone 16 Pro | Install, iPhone 16 Pro |
| ---------- | ----- | ------------------- | ------------------ | ----------------------- | ---------------------- |
| 2026-12-23 | 70    | 26.2 MB             | 27.6 MB            | 12.0 MB                 | 26.9 MB                |

Far below the 200 MB cellular download limit. No size tuning: TASK-360.51.
