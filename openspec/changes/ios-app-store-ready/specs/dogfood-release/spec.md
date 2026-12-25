## MODIFIED Requirements

### Requirement: One command has Xcode Cloud upload the iOS app to TestFlight for the internal testers

`pnpm ios:testflight` SHALL start the Xcode Cloud workflow whose id is in `apps/ios/xcode-cloud.json` on the pushed current branch, wait for the run to end, and fail unless the run's build is available to internal testers. That workflow SHALL build and upload every push to `jk` and start by hand on any branch. Its archive action SHALL make App Store eligible builds (`APP_STORE_ELIGIBLE`). The command SHALL print no key material.

#### Scenario: An internal-only archive is a workflow problem

- **WHEN** the iOS script test calls `workflowProblems` with the agreed workflow attributes, and then with a copy whose archive action has `buildDistributionAudience` `INTERNAL_ONLY`
- **THEN** the agreed attributes, whose one action is `ARCHIVE` of scheme `Pi` for `IOS` with `buildDistributionAudience` `APP_STORE_ELIGIBLE`, give no problem
- **AND** the `INTERNAL_ONLY` copy gives exactly one problem, which says the archive must be for TestFlight and the App Store
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/ios.test.mjs "an internal-only archive is a workflow problem"`

#### Scenario: The workflow is set up as agreed, its newest successful run built the current app code, and its build is available to internal testers

- **WHEN** `pnpm ios:testflight` has run on the pushed branch, and `node apps/ios/scripts/ios.mjs testflight-status` reads from the App Store Connect API the workflow whose id is `workflowId` in `apps/ios/xcode-cloud.json`, and that workflow's newest run whose `completionStatus` is `SUCCEEDED`
- **THEN** the workflow is enabled, its `containerFilePath` is `apps/ios/Pi.xcworkspace`, its `branchStartCondition` matches exactly the one branch `jk` (pattern `jk`, not a prefix), its `manualBranchStartCondition` matches all branches, and it has exactly one action, of type `ARCHIVE`, scheme `Pi`, `buildDistributionAudience` `APP_STORE_ELIGIBLE`
- **AND** `git diff --quiet <its sourceCommit.commitSha> HEAD -- apps/ios/Pi apps/ios/PiNotifications apps/ios/project.yml branding/brand.json crates/pi-remote-core crates/pi-remote-protocol` exits 0
- **AND** that run's build has `processingState` `VALID`, `buildAudienceType` `APP_STORE_ELIGIBLE`, and its beta detail's `internalBuildState` is `IN_BETA_TESTING`
- **AND** the command prints the run number, the build version and the commit and exits 0, and it exits 1 when any of these is not true, or when there is no workflow with that id or no successful run, and it names each workflow setting that differs
- **Verified by:** `node apps/ios/scripts/ios.mjs testflight-status`

### Requirement: The docs list every signing item and key, and no key material is in the repository

`apps/ios/README.md` SHALL have a `## TestFlight release` section that names each signing item and key and where it lives, what Xcode Cloud needs, the export compliance setting, where upload errors show, the final app icon, and the dogfood setup. No file tracked by git SHALL hold a private key.

#### Scenario: The readme lists the signing items and the repository holds no key

- **WHEN** `apps/ios/README.md` and the files tracked by git are read
- **THEN** the `## TestFlight release` section names `pnpm ios:testflight`, `testflight-status`, `Xcode Cloud`, `xcode-cloud.json`, `every push to jk`, `ci_post_clone.sh`, `Pi.xcworkspace`, `jkirsteins/pi-gui`, `6848133447`, `3VV9UBJX9L`, `~/.appstoreconnect/private_keys/AuthKey_3VV9UBJX9L.p8`, `7c4a2934-306b-4167-b087-30af3e9dea1c`, `Cloud Managed Apple Distribution`, `Apple Development`, `PiRelease.entitlements`, `ITSAppUsesNonExemptEncryption`, `/v1/apps/6848133447/buildUploads`, `PiGuiCommit`, `check-running-build.mjs`, `pi-gui.app.previous`, `TestFlight and App Store` and `approved it as the final icon`
- **AND** that section does not contain the word `placeholder`
- **AND** no tracked file ends in `.p8`, `.p12`, `.cer` or `.mobileprovision`, and no tracked file outside `openspec/` and `backlog/` matches `-----BEGIN [A-Z ]*PRIVATE KEY-----`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/release-docs.test.mjs "the readme lists every signing item and the repository holds no key"`
