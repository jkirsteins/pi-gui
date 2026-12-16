# pi iOS app

A SwiftUI app (bundle id `me.kirsteins.pi`) that follows and steers pi-gui desktop threads. It holds no business logic. It draws the view model of the Rust core in `crates/pi-remote-core` and performs the core's effects: WebSocket (URLSession), secure storage (Keychain), timer and randomness.

## Tools

- Xcode with an iOS simulator runtime, and `xcodegen` (`brew install xcodegen`).
- `rustup`. `rust-toolchain.toml` pins the toolchain and rustup installs it on first use. The scripts add the `aarch64-apple-ios-sim` target and install `boltffi_cli` 0.32.1 into `target/tools` themselves.

## Commands

Run all of them from the repository root.

| Command                                                                                              | What it does                                                                                                                                                                                                                                               |
| ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `node apps/ios/scripts/ios.mjs build`                                                                | Regenerates `apps/ios/generated` (Swift types and the BoltFFI package of the core) and `apps/ios/Pi.xcodeproj`, then builds the app and its UI tests for the simulator. Fails unless the app's `Info.plist` has the bundle id and the camera usage string. |
| `node apps/ios/scripts/ios.mjs test [--no-build] [--only <Target/Class/test>] [--env NAME=VALUE]...` | Builds (unless `--no-build`), makes a new simulator, runs the UI tests, and deletes the simulator, also on failure and on Ctrl-C. Without `--only` it skips `DesktopE2ETests`, which needs a real desktop. `--env` reaches the tests as `NAME`.            |
| `node apps/ios/scripts/ios.mjs signing`                                                              | Generates the project and checks the signing settings of both targets and `Pi/Pi.entitlements`. Exits 1 with the first difference.                                                                                                                         |
| `node apps/ios/scripts/ios.mjs record-app-attest --device <udid>`                                    | Builds, signs, installs and launches the app on that iPhone only, makes a real App Attest attestation and two assertions, and writes `apps/relay/test/fixtures/app-attest.json`. Exits 3 when the phone is locked.                                         |
| `pnpm check:ios`                                                                                     | Runs SwiftLint and swift-format over the app and the UI tests, without changing a file. See Guardrails.                                                                                                                                                    |
| `node apps/ios/scripts/ios.mjs guardrails`                                                           | Checks the build settings below and proves, with probe files in a temporary copy, that a warning fails the build.                                                                                                                                          |

Output goes to `target/ios` (the build and test products) and `target/ios-guardrails`. `apps/ios/generated` and `apps/ios/Pi.xcodeproj` are generated and not committed.

## Guardrails

Nothing relies on a globally installed tool. The repository pins every tool, and the scripts never use a copy found on `PATH`.

### Compiler settings

The app and the UI tests build with Swift 6 (`SWIFT_VERSION 6.0`), complete strict concurrency checking, and warnings as errors (`SWIFT_TREAT_WARNINGS_AS_ERRORS`, `GCC_TREAT_WARNINGS_AS_ERRORS`) in every configuration. XCTest's main-actor warnings stay warnings under `-warnings-as-errors`, so `build` also fails on any `warning:` line for a Swift file under `Pi/` or `PiUITests/`.

Every UI test class must be `@MainActor`. Plain strings from the view model show with `Text(verbatim:)`.

### SwiftLint

SwiftLint 0.65.1 runs in strict mode with `apps/ios/.swiftlint.yml`. The release zip is pinned by its SHA-256. Three layout rules are off because they reject what swift-format writes: `closure_parameter_position`, `opening_brace` and `trailing_comma`. All other default rules are on.

### swift-format

swift-format 604.0.0 checks the layout with `apps/ios/.swift-format` (4 spaces, line length 120, every other key written out). It has no release binary, so it is built once from the package in `apps/ios/tools/pi-ios-tools` (its `Package.resolved` pins every dependency by commit). The first build takes about 4 minutes.

### The tools cache

Both tools live in `~/Library/Caches/pi-gui/tools`, outside the worktrees, so every worktree shares one copy. Set `PI_GUI_TOOLS_DIR` to use another folder. The scripts download or build what is missing and check the version before they use a tool.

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

The `Pi` target is signed for team `FN5YR78T7X` (automatic signing, bundle id `me.kirsteins.pi`) with the App Attest entitlement `com.apple.developer.devicecheck.appattest-environment`. Debug sets it to `development` (`Pi/Pi.entitlements`), Release to `production` (`Pi/PiRelease.entitlements`). `PiUITests` has no team, so no build registers another App ID. `node apps/ios/scripts/ios.mjs signing` checks all of this. Only `record-app-attest` signs for a real device, and only `Pi`. Never run it for any device but the one you name with `--device`.

## Pair the simulator

The simulator has no App Attest, so the core sends the development proof, which only a relay in development mode accepts. The hosted relay refuses it (close code 4445). Run a development relay and point the desktop at it:

1. `pnpm --filter @pi-gui/relay dev` (a relay on `ws://localhost:8787`).
2. In the desktop app, set the relay URL to `ws://localhost:8787` in `Settings -> Phone access`.
3. Pair as usual with the "Pair a phone" button.

Saved simulator pairings from before this change have no key. Pair again.

## Debug seams

Only in debug builds: `PI_TEST_SCAN_RESULT` replaces the camera's result, and `PI_TEST_SEAMS=1` shows a "Simulate network change" button that feeds the same handler as the real network monitor.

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

## TestFlight release

`pnpm ios:testflight` archives the app in Release, signs it for distribution with automatic cloud signing and the App Store Connect API key, and uploads it to TestFlight as an internal-testing-only build. The tree must be clean. `node apps/ios/scripts/ios.mjs testflight-status` reads App Store Connect (read only) and fails unless the newest build is processed, available to internal testers and newer than the app's code. Processing takes about 5 to 30 minutes after the upload.

| Item                                                                                                                                | Where it lives                                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| App Store Connect app record "PadPi", app id `6848133447`, bundle id `me.kirsteins.pi`                                              | App Store Connect                                                                         |
| API key `3VV9UBJX9L`, issuer `7c4a2934-306b-4167-b087-30af3e9dea1c` (override with `ASC_KEY_ID`, `ASC_ISSUER_ID`)                   | `~/.appstoreconnect/private_keys/AuthKey_3VV9UBJX9L.p8`, never in the repository          |
| `Cloud Managed Apple Distribution` certificate                                                                                      | Apple's cloud; Xcode makes it on the first export; no local file                          |
| App Store provisioning profile "iOS Team Store Provisioning Profile: me.kirsteins.pi"                                               | Made by Xcode (`-allowProvisioningUpdates`)                                               |
| `Apple Development` certificate (Debug device builds, `record-app-attest`)                                                          | The login keychain                                                                        |
| App Attest environment                                                                                                              | `Pi/Pi.entitlements` (Debug, development), `PiRelease.entitlements` (Release, production) |
| Export compliance: uses non-exempt encryption (Noise, standard algorithms), declaration code in `ITSEncryptionExportComplianceCode` | `project.yml`; the declaration is in App Store Connect                                    |
| Privacy manifest (`C617.1` file timestamp reason)                                                                                   | `Pi/PrivacyInfo.xcprivacy`                                                                |

Upload errors show at `/v1/apps/6848133447/buildUploads`. The "Internal" beta group has access to every build.

Export compliance: the app uses the Noise protocol (X25519, ChaCha20-Poly1305, BLAKE2s, through the Rust crate `snow`). That is standard third-party encryption, not proprietary. The declaration id is `76f822d9-7101-4c1a-a5a8-ca120617619a`. French availability was set to Yes because the App Store Connect API accepts third-party encryption only together with it. TASK-360.14 revisits this before the App Store.

The app icon is a placeholder (the desktop pi icon, one file: `Pi/Assets.xcassets/AppIcon.appiconset/AppIcon.png`). TASK-360.14 is where the final icon is chosen; replacing that file swaps it.

The Swift 6.4 optimizer (Xcode 27) crashes in Release on a `switch` over an optional inside a SwiftUI getter (`PairView.errorText`). The getter uses `guard let` instead.

### Dogfood setup

- Relay: `wss://pi-relay.kirsteins.me`. Check with the relay's deployed-run test and `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 5`.
- Desktop: `pnpm --filter @pi-gui/desktop package:dir` writes the commit into the app's `Info.plist` as `PiGuiCommit`. Swap the new app into `apps/desktop/release/mac-arm64/pi-gui.app` of the primary checkout with two renames (the old app becomes `pi-gui.app.previous`, kept for rollback), then quit and reopen pi-gui. `node apps/desktop/scripts/check-running-build.mjs` checks the running app. Turn on `Settings -> Phone access`.
