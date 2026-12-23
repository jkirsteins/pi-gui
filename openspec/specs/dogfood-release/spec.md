# dogfood-release Specification

## Purpose

TBD - created by archiving change ios-testflight-release. Update Purpose after archive.

## Requirements

### Requirement: One command has Xcode Cloud upload the iOS app to TestFlight for the internal testers

`pnpm ios:testflight` SHALL start the Xcode Cloud workflow whose id is in `apps/ios/xcode-cloud.json` on the pushed current branch, wait for the run to end, and fail unless the run's build is available to internal testers. That workflow SHALL build and upload every push to `jk` and start by hand on any branch. The command SHALL print no key material.

#### Scenario: The workflow is set up as agreed, its newest successful run built the current app code, and its build is available to internal testers

- **WHEN** `pnpm ios:testflight` has run on the pushed branch, and `node apps/ios/scripts/ios.mjs testflight-status` reads from the App Store Connect API the workflow whose id is `workflowId` in `apps/ios/xcode-cloud.json`, and that workflow's newest run whose `completionStatus` is `SUCCEEDED`
- **THEN** the workflow is enabled, its `containerFilePath` is `apps/ios/Pi.xcworkspace`, its `branchStartCondition` matches exactly the one branch `jk` (pattern `jk`, not a prefix), its `manualBranchStartCondition` matches all branches, and it has exactly one action, of type `ARCHIVE`, scheme `Pi`, `buildDistributionAudience` `INTERNAL_ONLY`
- **AND** `git diff --quiet <its sourceCommit.commitSha> HEAD -- apps/ios/Pi apps/ios/project.yml crates/pi-remote-core crates/pi-remote-protocol` exits 0
- **AND** that run's build has `processingState` `VALID` and its beta detail's `internalBuildState` is `IN_BETA_TESTING`
- **AND** the command prints the run number, the build version and the commit and exits 0, and it exits 1 when any of these is not true, or when there is no workflow with that id or no successful run, and it names each workflow setting that differs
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

`apps/ios/README.md` SHALL have a `## TestFlight release` section that names each signing item and key and where it lives, what Xcode Cloud needs, the export compliance setting, where upload errors show, and the dogfood setup. No file tracked by git SHALL hold a private key.

#### Scenario: The readme lists the signing items and the repository holds no key

- **WHEN** `apps/ios/README.md` and the files tracked by git are read
- **THEN** the `## TestFlight release` section names `pnpm ios:testflight`, `testflight-status`, `Xcode Cloud`, `xcode-cloud.json`, `every push to jk`, `ci_post_clone.sh`, `Pi.xcworkspace`, `jkirsteins/pi-gui`, `6848133447`, `3VV9UBJX9L`, `~/.appstoreconnect/private_keys/AuthKey_3VV9UBJX9L.p8`, `7c4a2934-306b-4167-b087-30af3e9dea1c`, `Cloud Managed Apple Distribution`, `Apple Development`, `PiRelease.entitlements`, `ITSAppUsesNonExemptEncryption`, `/v1/apps/6848133447/buildUploads`, `PiGuiCommit`, `check-running-build.mjs`, `pi-gui.app.previous`, `placeholder` and `TASK-360.14`
- **AND** no tracked file ends in `.p8`, `.p12`, `.cer` or `.mobileprovision`, and no tracked file outside `openspec/` and `backlog/` matches `-----BEGIN [A-Z ]*PRIVATE KEY-----`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/release-docs.test.mjs "the readme lists every signing item and the repository holds no key"`

### Requirement: The user's confirmation from the phone is recorded

After the user installed the app from TestFlight, paired it with the desktop over mobile data, followed a thread, steered it and answered a card, the TASK-360.10 notes SHALL hold a line that starts with `Dogfooding confirmed by the user`, with the date and the TestFlight build version.

#### Scenario: The task notes on the base branch hold the user's confirmation

- **WHEN** the backlog file of TASK-360.10 on branch `jk` is searched
- **THEN** it holds the text `Dogfooding confirmed by the user`
- **Verified by:** `git grep -q -F "Dogfooding confirmed by the user" jk -- "backlog/tasks/task-360.10 - *"`
