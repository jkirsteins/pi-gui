## ADDED Requirements

### Requirement: One command uploads the iOS app to TestFlight for the internal testers

`pnpm ios:testflight` SHALL archive the `Pi` app in Release, sign it for distribution for team `FN5YR78T7X`, and upload it to the App Store Connect app `6848133447` as an internal-testing-only build. It SHALL use the API key file outside the repository and print no key material. App Store Connect SHALL accept the build with no manual step.

#### Scenario: The newest uploaded build is processed, available to internal testers and newer than the app's code

- **WHEN** `pnpm ios:testflight` has run on a clean checkout, and `node apps/ios/scripts/ios.mjs testflight-status` reads the newest build of app `6848133447` from the App Store Connect API
- **THEN** that build's `processingState` is `VALID` and its beta detail's `internalBuildState` is `IN_BETA_TESTING`
- **AND** its `uploadedDate` is later than the commit date of the newest commit that touches `apps/ios/Pi`, `apps/ios/project.yml`, `crates/pi-remote-core` or `crates/pi-remote-protocol`
- **AND** the command prints the build's version and exits 0, and it exits 1 when any of these is not true or when there is no build
- **Verified by:** `node apps/ios/scripts/ios.mjs testflight-status`

### Requirement: The desktop the user runs is a stamped build of the current code with phone access

`pnpm --filter @pi-gui/desktop package:dir` SHALL write the full commit id of `HEAD` into the built app's `Contents/Info.plist` under the key `PiGuiCommit`. The new build SHALL replace `apps/desktop/release/mac-arm64/pi-gui.app` in the primary checkout by two renames, and the old app SHALL stay as `pi-gui.app.previous`.

#### Scenario: The running pi-gui app has the phone addon and matches the current desktop code

- **WHEN** `node apps/desktop/scripts/check-running-build.mjs` reads `apps/desktop/release/mac-arm64/pi-gui.app` in the primary checkout (the first worktree that `git worktree list --porcelain` lists) and the running processes
- **THEN** a process runs `<that app>/Contents/MacOS/pi-gui` and started after the app folder's change time, so it was reopened after the swap
- **AND** that app's `Info.plist` has a `PiGuiCommit` that names a commit in this repository
- **AND** the app has `Contents/Resources/app.asar.unpacked/out/native/pi_remote_node.node`
- **AND** `git diff --quiet <PiGuiCommit> HEAD -- apps/desktop packages crates/pi-remote-node crates/pi-remote-protocol plugins/lifecycle` exits 0
- **AND** the command prints the app's path and commit and exits 0, and it exits 1 when the app is missing, no such process runs, or any of these is not true
- **Verified by:** `node apps/desktop/scripts/check-running-build.mjs`

### Requirement: The docs list every signing item and key, and no key material is in the repository

`apps/ios/README.md` SHALL have a `## TestFlight release` section that names each signing item and key and where it lives, the export compliance answer, where upload errors show, and the dogfood setup. No file tracked by git SHALL hold a private key.

#### Scenario: The readme lists the signing items and the repository holds no key

- **WHEN** `apps/ios/README.md` and the files tracked by git are read
- **THEN** the `## TestFlight release` section names `pnpm ios:testflight`, `testflight-status`, `6848133447`, `3VV9UBJX9L`, `~/.appstoreconnect/private_keys/AuthKey_3VV9UBJX9L.p8`, `7c4a2934-306b-4167-b087-30af3e9dea1c`, `Cloud Managed Apple Distribution`, `Apple Development`, `PiRelease.entitlements`, `ITSEncryptionExportComplianceCode`, `/v1/apps/6848133447/buildUploads`, `PiGuiCommit`, `check-running-build.mjs`, `pi-gui.app.previous`, `placeholder` and `TASK-360.14`
- **AND** no tracked file ends in `.p8`, `.p12`, `.cer` or `.mobileprovision`, and no tracked file holds the text `PRIVATE KEY-----`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/release-docs.test.mjs "the readme lists every signing item and the repository holds no key"`

### Requirement: The user's confirmation from the phone is recorded

After the user installed the app from TestFlight, paired it with the desktop over mobile data, followed a thread, steered it and answered a card, the TASK-360.10 notes SHALL hold a line that starts with `Dogfooding confirmed by the user`, with the date and the TestFlight build version.

#### Scenario: The task notes on the base branch hold the user's confirmation

- **WHEN** the backlog file of TASK-360.10 on branch `jk` is searched
- **THEN** it holds the text `Dogfooding confirmed by the user`
- **Verified by:** `git grep -q -F "Dogfooding confirmed by the user" jk -- "backlog/tasks/task-360.10 - *"`
