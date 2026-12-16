## Context

TASK-360.10 starts dogfooding: the user installs the iOS app from TestFlight and drives the rest of the epic from the phone. The pieces:

- The iOS app (`apps/ios`, xcodegen spec `project.yml`, script `apps/ios/scripts/ios.mjs`). It has `build`, `test`, `signing`, `record-app-attest`, `guardrails` and `lint`, but no release command.
- The App Store Connect app record exists: app id `6848133447`, name "PadPi", bundle id `me.kirsteins.pi`, SKU `pi-gui`. It has an internal beta group "Internal" (`addc5103-559d-4712-926f-54a180088662`, `hasAccessToAllBuilds: true`) with the user's two addresses as testers.
- The App Store Connect API key `3VV9UBJX9L` (issuer `7c4a2934-306b-4167-b087-30af3e9dea1c`) at `~/.appstoreconnect/private_keys/AuthKey_3VV9UBJX9L.p8`. It belongs to an account with the Admin role.
- The hosted relay at `wss://pi-relay.kirsteins.me`.
- The packaged desktop app the user runs: `/Users/janis.kirsteins/Projects/pi-gui/apps/desktop/release/mac-arm64/pi-gui.app` (built 2026-12-16 21:22, signed with Apple Development, no record of its commit).

The model is the user's ragetetris project. It uploads through an on-demand Xcode Cloud workflow that a command starts with the App Store Connect API (`~/Projects/ragetetris/docs/STATE.md`). On 2026-12-16 the user chose the same path for this app, replacing the local upload that the first approved design had (Decision 5).

## Goals / Non-Goals

Goals: one command has Xcode Cloud build and upload a build that App Store Connect accepts with no manual step (after the one-time workflow setup by the user); a check proves the build is processed and available to internal testers; a stamped desktop build with phone access runs on the user's Mac; docs list every signing item and key; the user's confirmation is recorded.

Non-goals: app features, the relay protocol, desktop phone-access behaviour, GitHub CI, tests on Xcode Cloud, App Store submission (TASK-360.14), a desktop release pipeline.

## Decisions

### 1. Per-configuration entitlements (`apps/ios/project.yml`)

Remove the `entitlements:` block of target `Pi`. With it, xcodegen sets `CODE_SIGN_ENTITLEMENTS` for every configuration, and a per-configuration value is ignored (spike 6). Keep `Pi/Pi.entitlements` as it is (development). Add `Pi/PiRelease.entitlements` with the one key `com.apple.developer.devicecheck.appattest-environment` = `production`. Change the target's `settings:` to:

```yaml
settings:
  base:
    PRODUCT_BUNDLE_IDENTIFIER: me.kirsteins.pi
    DEVELOPMENT_TEAM: FN5YR78T7X
    CODE_SIGN_STYLE: Automatic
  configs:
    Debug:
      CODE_SIGN_ENTITLEMENTS: Pi/Pi.entitlements
    Release:
      CODE_SIGN_ENTITLEMENTS: Pi/PiRelease.entitlements
```

`ios.mjs signing` checks the new values (see the `ios-app` delta). `record-app-attest` builds Debug, so its fixture stays a development attestation. The relay accepts both `appattestdevelop` and `appattest` (`apps/relay/src/attest.ts`), so no relay change is needed.

### 2. What App Store Connect needs (`apps/ios/project.yml`, `apps/ios/Pi/`)

`xcrun altool --validate-app` on an exported IPA showed four errors (spike 4). The fixes, all proven by validation (spikes 5 and 15):

- **App icon.** Add `Pi/Assets.xcassets/Contents.json` (`{"info":{"author":"xcode","version":1}}`) and `Pi/Assets.xcassets/AppIcon.appiconset/` with `AppIcon.png` and this `Contents.json`: `{"images":[{"filename":"AppIcon.png","idiom":"universal","platform":"ios","size":"1024x1024"}],"info":{"author":"xcode","version":1}}`. xcodegen already sets `ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon`. Make `AppIcon.png` from the desktop icon with the recipe in Decision 7. It is 1024x1024, RGB, no alpha.
- **Orientations.** Add to `info.properties`: `UISupportedInterfaceOrientations` with `UIInterfaceOrientationPortrait`, `UIInterfaceOrientationPortraitUpsideDown`, `UIInterfaceOrientationLandscapeLeft`, `UIInterfaceOrientationLandscapeRight`. The target builds for iPhone and iPad (`TARGETED_DEVICE_FAMILY = 1,2`), and iPad multitasking needs all four. This keeps today's behaviour: without the key the app already rotates.
- **Privacy manifest.** Add `Pi/PrivacyInfo.xcprivacy`: `NSPrivacyTracking` false, empty `NSPrivacyTrackingDomains` and `NSPrivacyCollectedDataTypes`, and one `NSPrivacyAccessedAPITypes` entry: `NSPrivacyAccessedAPICategoryFileTimestamp` with reason `C617.1`. The statically linked Rust core references `_fstat` (spike 4b), which is on Apple's required-reason list. No other listed symbol or API appears in the binary.
- **Purpose strings.** The app links VisionKit for the camera and already has `NSCameraUsageDescription`. DeviceCheck, Network and Security need none. Validation found no missing purpose string (ASC error 90683 did not appear).
- **Export compliance.** Set `ITSAppUsesNonExemptEncryption: false` in `info.properties`, as all the user's other apps do (`~/Projects/ragetetris/ios/project.yml` line 78, GymApp, KcalApp, noprocrast). This is the user's final decision of 2026-12-16. There is no `ITSEncryptionExportComplianceCode`. Spike 15 proved App Store Connect validation passes with no errors.

### 3. Export compliance: no non-exempt encryption declared (user decision, final)

The build declares `ITSAppUsesNonExemptEncryption` false (Decision 2). It carries no compliance code, and nothing waits for one. Nobody calls the encryption declaration API again.

A declaration filed earlier in build stays as it is, untouched: id `76f822d9-7101-4c1a-a5a8-ca120617619a`. The README names it in one line.

### 4. Release getter that crashes the Swift 6.4 optimizer (`apps/ios/Pi/Views/PairView.swift`)

In Release (`-O`), Swift 6.4 (Xcode 27.0, build 27A266a) crashes in pass `CopyPropagation` on `PairView.errorText` (spike 3). Rewrite the getter to:

```swift
    private var errorText: String? {
        guard let error = core.view.pairingError else { return nil }
        switch error {
        case .invalidCode: return "This is not a pi-gui pairing code."
        case .refused: return "The desktop refused this code. Make a new code in pi-gui Settings."
        }
    }
```

With this change the Release archive succeeds (spike 3). The texts do not change.

### 5. Xcode Cloud build, `ios.mjs generate`, `testflight` and `testflight-status`

The user decided on 2026-12-16 that Xcode Cloud builds, signs and uploads the app, on demand. The local archive and upload path is dropped: Xcode Cloud owns the build numbers, and a local upload with its own build number would block Xcode Cloud's (a ragetetris lesson). Remove the local `testflight` body (archive, entitlement check, ExportOptions, export) and its README text. `testflight` now starts the Xcode Cloud workflow. The user's "no CI" rule still holds for GitHub CI.

**Committed workspace.** Add `apps/ios/Pi.xcworkspace/contents.xcworkspacedata`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<Workspace
   version = "1.0">
   <FileRef
      location = "group:Pi.xcodeproj">
   </FileRef>
</Workspace>
```

`Pi.xcodeproj` stays generated and git-ignored. Xcode Cloud needs a container file in the repository: ragetetris's Create Workflow failed on its git-ignored `.xcodeproj` and worked once a committed `.xcworkspace` pointed at it (`~/Projects/ragetetris/docs/STATE.md`; its workflow's `containerFilePath` is `ios/GarbageStack.xcworkspace`, spike 12). The app has only local packages (`generated/PiRemoteCore`, `generated/PiRemoteTypes`), so no `Package.resolved` is needed. Add `/apps/ios/Pi.xcworkspace/xcuserdata/` to `.gitignore`. Xcode writes an empty `xcshareddata/` folder; commit nothing from it.

**`ios.mjs generate`.** A new command: `await generateCore()`, then `xcodegen generate --quiet` in `apps/ios`. Add it to the usage line and the header comment.

**`apps/ios/ci_scripts/ci_post_clone.sh`** (executable, next to the workspace, as Xcode Cloud requires):

```bash
#!/bin/bash
# Xcode Cloud post-clone: install the tools, build the Rust core and its bindings, generate Pi.xcodeproj.
set -euo pipefail
cd "${CI_PRIMARY_REPOSITORY_PATH:?CI_PRIMARY_REPOSITORY_PATH is not set}"
for tool in xcodegen node; do
  command -v "$tool" >/dev/null || brew install "$tool"
done
if ! command -v rustup >/dev/null; then
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain none --no-modify-path
fi
export PATH="$HOME/.cargo/bin:$PATH"
node apps/ios/scripts/ios.mjs generate
```

rustup installs the toolchain and targets pinned in `rust-toolchain.toml` on first use. `generateCore` adds the iOS targets and installs `boltffi_cli` itself. Spike 13 ran this script in a clean copy with an empty `HOME`, no Rust and a bare `PATH`: it installed rustup and Rust 1.95.0, built the core and the bindings, and generated the project with the `Pi` scheme in about 4 minutes. xcodegen needs `USER` set; Xcode Cloud sets it.

**Build and version numbers.** In `project.yml`, target `Pi`: add `MARKETING_VERSION: "1.0"` and `CURRENT_PROJECT_VERSION: "1"` to `settings.base`, and set `info.properties` `CFBundleShortVersionString: $(MARKETING_VERSION)` and `CFBundleVersion: $(CURRENT_PROJECT_VERSION)`. This is the ragetetris pattern, whose Xcode Cloud builds got Xcode Cloud's numbers. Today `Pi/Info.plist` has the literal `1`.

**`ascRequest(method, apiPath, body)`.** Generalize `ascGet` into this (same JWT). `ascGet(apiPath)` calls `ascRequest("GET", apiPath)`. Add `ascAll(apiPath)`: follows `links.next` and returns every item of `data`.

**`apps/ios/xcode-cloud.json`** (new, not secret): `{"workflowId": "13315CBD-54EA-4612-9EC8-2FF66DF0D090"}`. The workflow is found by this id, never by name (the user keeps the workflow's name as it is).

**`findWorkflow()`** (shared): read `workflowId` from that file. `GET /v1/ciWorkflows/<workflowId>?fields[ciWorkflows]=name,isEnabled,containerFilePath,branchStartCondition,manualBranchStartCondition,actions`. Fail with `Xcode Cloud workflow <id> from apps/ios/xcode-cloud.json was not found.` on HTTP 404. Return the workflow id and its attributes. It does not look up the product.

**`workflowProblems(attributes)`** (shared) returns one text per difference from the agreed setup, empty when it matches:

- `isEnabled` is true.
- `containerFilePath` is `apps/ios/Pi.xcworkspace`.
- `branchStartCondition.source` has `isAllMatch` false and `patterns` exactly `[{"pattern":"jk","isPrefix":false}]` (every push to `jk` builds).
- `manualBranchStartCondition.source.isAllMatch` is true (any branch by hand).
- `actions` has exactly one item: `actionType` `ARCHIVE`, `scheme` `Pi`, `platform` `IOS`, `buildDistributionAudience` `INTERNAL_ONLY`.

The TestFlight Internal Testing post-action to group "Internal" is not in the API's workflow attributes, so no command can read it. The `IN_BETA_TESTING` state of the build, and the group's `hasAccessToAllBuilds`, cover the result.

**`testflight`** (root script `ios:testflight`, unchanged name):

1. Fail with `Commit your changes first.` when `git status --porcelain --untracked-files=no` prints anything. `branch` = `git rev-parse --abbrev-ref HEAD`; fail on `HEAD`. Run `git fetch origin <branch>`; fail with `Push <branch> first: Xcode Cloud builds what GitHub has.` unless `git rev-parse HEAD` equals `git rev-parse origin/<branch>`.
2. `findWorkflow()`. Fail with each text of `workflowProblems` when it returns any. Then `GET /v1/ciWorkflows/<workflow>/repository?fields[scmRepositories]=ownerName,repositoryName`. `ascAll("/v1/scmRepositories/<repo>/gitReferences?fields[scmGitReferences]=name,kind,isDeleted&limit=200")`; take the item with `kind` `BRANCH`, `name` equal to `branch` and `isDeleted` false. Fail with `Xcode Cloud does not list branch <branch> yet. Wait a minute and run this again.` when there is none.
3. `POST /v1/ciBuildRuns` with `{"data":{"type":"ciBuildRuns","relationships":{"workflow":{"data":{"type":"ciWorkflows","id":"<workflow>"}},"sourceBranchOrTag":{"data":{"type":"scmGitReferences","id":"<ref>"}}}}}`. Print `started Xcode Cloud build <number>`.
4. Every 30 seconds, at most 90 minutes: `GET /v1/ciBuildRuns/<run>?fields[ciBuildRuns]=number,executionProgress,completionStatus,sourceCommit`. Print each change of `executionProgress`. When it is `COMPLETE`, fail unless `completionStatus` is `SUCCEEDED`; on failure print, for each action of `GET /v1/ciBuildRuns/<run>/actions`, the `message` of each issue from `GET /v1/ciBuildActions/<action>/issues`. Fail unless `sourceCommit.commitSha` equals `HEAD`.
5. `GET /v1/ciBuildRuns/<run>/builds`; take the one build id. Every 30 seconds, at most 60 minutes: `GET /v1/builds/<id>?include=buildBetaDetail&fields[builds]=version,processingState&fields[buildBetaDetails]=internalBuildState`. Fail when `processingState` is `INVALID` or `FAILED`, naming `/v1/apps/6848133447/buildUploads`. Stop waiting when `processingState` is `VALID` and `internalBuildState` is not `PROCESSING`. Fail unless it is `IN_BETA_TESTING` (for example `MISSING_EXPORT_COMPLIANCE`).
6. Print `ok: Xcode Cloud build <number> uploaded build <version>; it is IN_BETA_TESTING for internal testers.`

**`testflight-status`** (the check of scenario 2, read only):

1. `findWorkflow()`. Fail with each text of `workflowProblems`, one per line, when it returns any.
2. `GET /v1/ciWorkflows/<workflow>/buildRuns?sort=-number&limit=20&fields[ciBuildRuns]=number,completionStatus,sourceCommit`. Take the first run with `completionStatus` `SUCCEEDED`. Fail with `No successful run of Xcode Cloud workflow <id> yet.` when there is none.
3. Let `commit` be its `sourceCommit.commitSha`. Fail with `Run git fetch: commit <commit> is not here.` unless `git cat-file -e <commit>^{commit}` exits 0. Fail with `The newest successful run built <commit>, and the app changed since in: <paths>` unless `git diff --quiet <commit> HEAD -- apps/ios/Pi apps/ios/project.yml crates/pi-remote-core crates/pi-remote-protocol` exits 0.
4. `GET /v1/ciBuildRuns/<run>/builds`, then `GET /v1/builds/<id>?include=buildBetaDetail&fields[builds]=version,processingState&fields[buildBetaDetails]=internalBuildState`. Fail unless `processingState` is `VALID` and `internalBuildState` is `IN_BETA_TESTING`, naming the state.
5. Print `ok: Xcode Cloud build <number> (build <version>, commit <commit>) is VALID and IN_BETA_TESTING for internal testers` and exit 0.

Spike 12 ran each read of these steps against the user's ragetetris product and got the expected shapes. No PadPi product exists yet. `POST /v1/ciBuildRuns` was not run: it starts a cloud build.

### 6. Desktop build stamp and check

In `apps/desktop/package.json`, `package:dir` becomes `pnpm run build && electron-builder --mac --dir --publish never -c.mac.extendInfo.PiGuiCommit=$(git rev-parse HEAD)`. electron-builder writes the value into `Contents/Info.plist` (spike 9). Only `package:dir` changes.

`apps/desktop/scripts/check-running-build.mjs` (scenario "The running pi-gui app..."):

1. The app is `<primary checkout>/apps/desktop/release/mac-arm64/pi-gui.app`, where `<primary checkout>` is the path on the first `worktree ` line of `git worktree list --porcelain` (today `/Users/janis.kirsteins/Projects/pi-gui`). Fail with `<app> does not exist.` when it is missing.
2. Run `ps -axo pid=,lstart=,command=`. Take the lines whose command is exactly `<app>/Contents/MacOS/pi-gui`. The helper processes live under `Contents/Frameworks`, so they do not match. Fail with `pi-gui is not running from <app>.` when no line matches. Fail with `pi-gui was started before <app> was put in place: quit and reopen it.` unless some matching process started (`lstart`, parsed with `Date.parse`) after the app folder's `fs.statSync(app).ctimeMs`. The rename of the swap sets that time (checked: a rename moves a folder's ctime forward), so an old process that still runs the replaced app fails.
3. Read `PiGuiCommit` with `plutil -extract PiGuiCommit raw -o - <app>/Contents/Info.plist`. Fail with `<app> has no PiGuiCommit: build it with pnpm --filter @pi-gui/desktop package:dir.` when it is empty or `plutil` fails.
4. Fail unless `git cat-file -e <commit>^{commit}` exits 0.
5. Fail unless `<app>/Contents/Resources/app.asar.unpacked/out/native/pi_remote_node.node` exists.
6. Fail with `<app> was built from <commit>, which differs from HEAD in: <paths>` unless `git diff --quiet <commit> HEAD -- apps/desktop packages crates/pi-remote-node crates/pi-remote-protocol plugins/lifecycle` exits 0. Get `<paths>` from `git diff --name-only` with the same arguments.
7. Print `ok: <app> runs commit <commit> with the phone addon` and exit 0.

Where the build goes (user decision, 2026-12-16): it replaces the app in the primary checkout, `/Users/janis.kirsteins/Projects/pi-gui/apps/desktop/release/mac-arm64/pi-gui.app`, by two renames and never by copying files over the running app:

1. Build in this worktree with `pnpm --filter @pi-gui/desktop package:dir`. Verify the new app: `plutil -extract PiGuiCommit raw -o - apps/desktop/release/mac-arm64/pi-gui.app/Contents/Info.plist` prints the output of `git rev-parse HEAD`, and `app.asar.unpacked/out/native/pi_remote_node.node` exists. Stop on any failure; the old app stays untouched.
2. Move the new app next to the target first, on the same volume, so both swap steps are plain renames: `mv <worktree>/apps/desktop/release/mac-arm64/pi-gui.app <primary>/apps/desktop/release/mac-arm64/pi-gui.app.next`. Both folders are on the same disk, so `mv` is one rename.
3. If `<primary>/apps/desktop/release/mac-arm64/pi-gui.app.previous` exists, stop and report to the lead; never delete or overwrite it.
4. `mv <primary>/.../pi-gui.app <primary>/.../pi-gui.app.previous` (one rename), then right away `mv <primary>/.../pi-gui.app.next <primary>/.../pi-gui.app` (one rename).
5. Keep `pi-gui.app.previous` for rollback. Never delete it. Do not touch the running process.
6. Report to the lead at once. The lead asks the user to quit and reopen pi-gui. This pauses every running thread once.

The running process keeps its open files after the rename, so it does not break while it runs. The `release` folder is ignored by git.

### 7. Icon recipe (run once by the implementer)

```sh
iconutil -c iconset -o /tmp/pi-icon.iconset apps/desktop/resources/icon.icns
python3 -I - <<'EOF'
from PIL import Image
src = Image.open('/tmp/pi-icon.iconset/icon_512x512@2x.png').convert('RGBA')
inner = src.crop((100, 100, 924, 924))
canvas = Image.new('RGB', (824, 824), (16, 18, 22))
canvas.paste(inner, (0, 0), inner)
canvas.resize((1024, 1024), Image.LANCZOS).save('apps/ios/Pi/Assets.xcassets/AppIcon.appiconset/AppIcon.png')
EOF
```

It cuts the dark rounded square out of the macOS icon and fills the corners with the same dark colour, so the iOS icon is opaque and full bleed. Pillow 12.2.0 is installed on this Mac.

### 8. Docs (`apps/ios/README.md`, section `## TestFlight release`)

A short intro and the commands (`pnpm ios:testflight`, `node apps/ios/scripts/ios.mjs testflight-status`, `node apps/ios/scripts/ios.mjs generate`). Then what Xcode Cloud needs: the committed `Pi.xcworkspace`, `ci_scripts/ci_post_clone.sh` (what it installs and builds), the workflow (found by the id in `xcode-cloud.json`, its settings as in Decision 10), that every push to jk builds and goes to TestFlight internal testing (once this change is merged; before that only task branches built by hand), App Store Connect's access to the GitHub repository `jkirsteins/pi-gui`, and that Xcode Cloud owns the build numbers, so never upload a local build. Then a table with one row per item: what it is, where it lives, who makes it.

| Item                                                                                                              | Where it lives                                                                            |
| ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| App Store Connect app record "PadPi", app id `6848133447`, bundle id `me.kirsteins.pi`                            | App Store Connect                                                                         |
| API key `3VV9UBJX9L`, issuer `7c4a2934-306b-4167-b087-30af3e9dea1c` (override with `ASC_KEY_ID`, `ASC_ISSUER_ID`) | `~/.appstoreconnect/private_keys/AuthKey_3VV9UBJX9L.p8`, never in the repository          |
| `Cloud Managed Apple Distribution` certificate                                                                    | Apple's cloud; Xcode Cloud signs with it; no local file                                   |
| App Store provisioning profile "iOS Team Store Provisioning Profile: me.kirsteins.pi"                             | Managed by Xcode Cloud                                                                    |
| Xcode Cloud workflow (id in `apps/ios/xcode-cloud.json`) and its access to GitHub `jkirsteins/pi-gui`             | App Store Connect                                                                         |
| `Apple Development` certificate (Debug device builds, `record-app-attest`)                                        | The login keychain                                                                        |
| App Attest environment                                                                                            | `Pi/Pi.entitlements` (Debug, development), `PiRelease.entitlements` (Release, production) |
| Export compliance: `ITSAppUsesNonExemptEncryption` false, as in the user's other apps                             | `project.yml`                                                                             |
| Privacy manifest (`C617.1` file timestamp reason)                                                                 | `Pi/PrivacyInfo.xcprivacy`                                                                |

Then: upload errors show at `/v1/apps/6848133447/buildUploads`; the "Internal" group gets every build; the Swift 6.4 crash note (Decision 4). Then a `### Dogfood setup` part: the relay (`wss://pi-relay.kirsteins.me`, check with the relay's deployed-run test and `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 5`), the desktop (`pnpm --filter @pi-gui/desktop package:dir`, the `PiGuiCommit` stamp, the swap of Decision 6 into `apps/desktop/release/mac-arm64/pi-gui.app` with the rollback copy `pi-gui.app.previous`, `node apps/desktop/scripts/check-running-build.mjs`, `Settings -> Phone access`).

The section also has one line naming the existing declaration `76f822d9-7101-4c1a-a5a8-ca120617619a` (left untouched), and says the app icon is a placeholder (the desktop pi icon) until TASK-360.14, where the user chooses the final icon. The icon is the one file `Pi/Assets.xcassets/AppIcon.appiconset/AppIcon.png`; replacing that file swaps it.

`apps/ios/scripts/release-docs.test.mjs` has one test, `the readme lists every signing item and the repository holds no key`. It reads the section from `## TestFlight release` to the next `## ` heading, and asserts each text of the scenario is in it. It lists tracked files with `git ls-files -z` and asserts none ends in `.p8`, `.p12`, `.cer` or `.mobileprovision`. It runs `git grep -l -E -- '-----BEGIN [A-Z ]*PRIVATE KEY-----' -- . ':!openspec' ':!backlog'` and asserts no output (as built: archived specs and tasks quote the marker text). Add the file to the `test:guards` list in the root `package.json`.

### 9. Relay: no change

Spike 1: `pnpm relay:deploy --dry-run --outdir` on the current code gives a `worker.js` with SHA-256 `c1ee205e2c3380727a6e010de7495f13d215da4bbba19a156d06234c4730e337`. The script deployed on Cloudflare (read through the Cloudflare API, the multipart part `worker.js`) has the same SHA-256, and the one `ROOM` binding. The last record in `apps/relay/README.md` is the same hash. The live smoke passed. The existing scenario "the deployed run records a live smoke run of the current bundle in production mode" of the `relay` capability passes and stays the guard. If a relay source change lands on `jk` before this task ends, the implementer redeploys through the Cloudflare MCP tools as the relay README describes, never with `wrangler login` or `wrangler deploy`.

### 10. The Xcode Cloud workflow (made by the user)

The user made the workflow in Xcode: id `13315CBD-54EA-4612-9EC8-2FF66DF0D090`, product found by `filter[app]=6848133447`, `containerFilePath` `apps/ios/Pi.xcworkspace`, scheme `Pi`. Its settings (user decision, 2026-12-16):

1. Start condition Branch Changes on `jk` only: every push to `jk` builds and goes to TestFlight. `main` is stale. Builds on `jk` work only after this change is merged, because `jk` has no workspace and no `ci_scripts` until then (run #1 on `main` failed for that reason).
2. Start condition Manual Start for any branch: task branches build on demand with `pnpm ios:testflight`.
3. One action: Archive - iOS, Deployment Preparation "TestFlight (Internal Testing Only)". No Build action.
4. Post-action TestFlight Internal Testing, group "Internal".
5. The name stays as the user set it. Commands use the id only.

The implementer does not ask the user to redo settings. `testflight-status` reads them (`workflowProblems`), and the implementer reports any difference to the lead. Spike 16 read the workflow after the user's update: all checked settings match, and its name is `TestFlight`.

## Risks / Trade-offs

- [The build stays in `MISSING_EXPORT_COMPLIANCE` or `processingState` `INVALID`] -> `testflight` and `testflight-status` fail and name the state. The implementer reads `/v1/apps/6848133447/buildUploads` and the email from App Store Connect, fixes, and starts a new cloud build.
- [`ci_post_clone.sh` fails on Xcode Cloud] -> `testflight` prints the issues of the failed run's actions. Spike 13 proved the script in a clean local environment only; the Xcode Cloud image may differ (for example no Homebrew), which the first run shows.
- [The Rust build makes every cloud build about 5 minutes longer] -> Accepted; builds are on demand.
- [Internal testers are `NOT_INVITED` today] -> Testers of an internal group get access when a build is in it. If the user does not see the build in the TestFlight app, the implementer sends `POST /v1/betaTesterInvitations` for the tester the user names (task 5.3).
- [A later Swift compiler fixes or moves the crash] -> The rewrite is plain Swift and stays correct either way.
- [Quitting pi-gui stops every running thread] -> The user does it once, right after the swap.
- [The new desktop build is broken] -> `pi-gui.app.previous` stays for rollback: quit, rename it back, reopen.

## Spikes (all on 2026-12-16, outside the worktree, nothing uploaded or deployed)

1. **Relay version.** Dry-run bundle SHA-256 `c1ee205e...e337` equals the deployed script's `worker.js` (Cloudflare API, read only) and the README's last record. `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 5` printed `RELAY_SMOKE_OK`.
2. **App Store Connect.** The API works with key `3VV9UBJX9L`. The app `6848133447` "PadPi" exists with 0 builds. Group "Internal" is internal with access to all builds. Certificates: only Development and Developer ID; no distribution certificate. The key's account has the Admin role.
3. **Release archive.** In a `git archive` copy in `/tmp/spike-ios`, `ios.mjs signing` built the core (exit 0). `xcodebuild archive` in Release failed: Swift 6.4 crashed in `CopyPropagation` on `PairView.errorText`. With the Decision 4 rewrite, `** ARCHIVE SUCCEEDED **` with `-allowProvisioningUpdates` and the API key.
4. **Export and validation.** `-exportArchive` with `destination` `export` succeeded. `DistributionSummary.plist` shows certificate type `Cloud Managed Apple Distribution` and profile `iOS Team Store Provisioning Profile: me.kirsteins.pi`. The IPA's entitlements have `appattest-environment` `production`, `beta-reports-active` true, `get-task-allow` false. `xcrun altool --validate-app` (validation only, no upload) failed with 90022 and 90023 (no 120x120 iPhone and 152x152 iPad icon), 90713 (no `CFBundleIconName`) and 90474 (no orientations).
   4b. `nm -u` on the app binary shows `_fstat`, the only required-reason symbol. There are no embedded frameworks.
5. **Validation after the fixes.** With the icon, the orientations, the privacy manifest and `ITSAppUsesNonExemptEncryption` true, validation reported one error: 90592, the export compliance code is missing. The icon, orientation and purpose string errors were gone.
6. **Entitlements per configuration.** With the `entitlements:` block, a `configs` value for `CODE_SIGN_ENTITLEMENTS` is ignored. Without it, `-showBuildSettings` shows `Pi/Pi.entitlements` for Debug and `Pi/PiRelease.entitlements` for Release.
7. **Encryption declaration.** `GET /v1/appEncryptionDeclarations?filter[app]=6848133447` returns none. A `POST` with empty attributes returned 409 naming the required fields `appDescription`, `availableOnFrenchStore`, `containsProprietaryCryptography` and `containsThirdPartyCryptography`. So the key may create one. None was created.
8. **Node JWT.** An ES256 token from `node:crypto` (`dsaEncoding: "ieee-p1363"`) read the app record (HTTP 200). The `testflight-status` query returned `processingState` and `internalBuildState` for another of the user's apps.
9. **Desktop stamp.** `electron-builder --mac --dir -c.mac.extendInfo.PiGuiCommit=abc123` on a minimal app wrote `PiGuiCommit` `abc123` into `Info.plist`. The running desktop is pid 1377 at `.../apps/desktop/release/mac-arm64/pi-gui.app/Contents/MacOS/pi-gui` and has `app.asar.unpacked/out/native/pi_remote_node.node`.
10. **Confirmation check.** `git grep -q -F "OpenSpec change: ios-testflight-release" jk -- "backlog/tasks/task-360.10 - *"` exits 0, and the same with `Dogfooding confirmed by the user` exits 1 today.
11. **Swap detection.** Renaming a folder in `/tmp` moved its `ctimeMs` forward by the time since it was made (about 2 s in the spike). The running desktop (pid 1377) reports its start time through `ps -o lstart=`.
12. **Xcode Cloud API (read only).** Against the user's ragetetris product: `GET /v1/ciProducts?filter[app]=6846442228` returns its one product; `/v1/ciProducts/<id>/workflows`, `/primaryRepositories`, `/v1/scmRepositories/<id>/gitReferences` (fields `name`, `kind`, `isDeleted`), `/v1/ciWorkflows/<id>/buildRuns?sort=-number` (with `sourceCommit.commitSha`, `executionProgress`, `completionStatus`) and `/v1/ciBuildRuns/<id>/builds` all return what Decision 5 reads. That workflow's `containerFilePath` is `ios/GarbageStack.xcworkspace` and its action is `ARCHIVE` with `buildDistributionAudience` `INTERNAL_ONLY`. PadPi has no product yet (`filter[app]=6848133447` returns none).
13. **Post-clone in a clean environment.** In a `git archive` copy of commit `4a3aa0b8` with `ios.mjs generate` and the Decision 5 script added: `env -i HOME=<empty> USER=$USER PATH=/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin CI_PRIMARY_REPOSITORY_PATH=<copy> bash apps/ios/ci_scripts/ci_post_clone.sh` exited 0 in about 4 minutes and wrote `Pi.xcodeproj` with the `Pi` scheme. Without `USER`, xcodegen fails with "Couldn't find current username". xcodegen and node were already in `/opt/homebrew/bin`, so `brew install` was not exercised. Then `xcodebuild -list -workspace Pi.xcworkspace` showed the scheme `Pi`, and `xcodebuild archive -workspace Pi.xcworkspace -scheme Pi -configuration Release` succeeded.
14. **Compliance with the declaration filed.** Declaration `76f822d9-...` is `CREATED`, `codeValue` null, no document. The IPA exported from spike 13's archive (`ITSAppUsesNonExemptEncryption` true, no code) still fails `altool --validate-app` with 90592: "The export compliance key value [] in the app's Info.plist doesn't match the key value of the app's export compliance documentation".
15. **No non-exempt encryption.** In a `git archive` copy of `4a3aa0b8` with `ITSAppUsesNonExemptEncryption: false` and the workspace added: the Release archive through `Pi.xcworkspace` succeeded, the export succeeded, and `xcrun altool --validate-app` printed `VERIFY SUCCEEDED with no errors` (no upload). The archived `Info.plist` has `ITSAppUsesNonExemptEncryption` false.
16. **Workflow settings.** `GET /v1/ciWorkflows/13315CBD-54EA-4612-9EC8-2FF66DF0D090` returned `branchStartCondition` with the one pattern `jk` (`isPrefix` false), `manualBranchStartCondition` `isAllMatch` true, one action `ARCHIVE` scheme `Pi` `INTERNAL_ONLY`, `containerFilePath` `apps/ios/Pi.xcworkspace`, `isEnabled` true, name `TestFlight`. It has no field for post-actions.

## Review bar

The checks prove:

- The Debug and Release signing settings and both entitlement files (`ios.mjs signing`).
- That the workflow named in `xcode-cloud.json` has the agreed start conditions, container and single internal-only Archive action, and that its newest successful run built a commit whose app code equals `HEAD`, and that its build is processed and cleared for internal testers, which also proves the export compliance setting was accepted (`testflight-status`). This also proves the icon, orientations, privacy manifest and compliance code were enough, because App Store Connect rejects the upload otherwise.
- That pi-gui runs from the primary checkout's `release/mac-arm64/pi-gui.app` and was reopened after the swap, and that this app has the phone addon and was built from a commit whose desktop, packages, bridge, protocol and lifecycle files equal `HEAD` (`check-running-build.mjs`).
- The docs list and the absence of key files and private key text in tracked files.
- That the user's confirmation is in the task notes.

They leave out, as accepted risks:

- The workflow's TestFlight post-action and Xcode version: the API does not show them.

- That the uploaded build really carries the production App Attest entitlement. Xcode Cloud archives Release, which uses `PiRelease.entitlements` (scenario 1), but no check reads the uploaded build. The user's pairing through the hosted relay exercises it.
- That `ci_post_clone.sh` works on Xcode Cloud before the first cloud run. Scenario 2 fails until a cloud build succeeds, so a broken script shows there.
- That the desktop was built from a clean tree. The stamp is `HEAD`, even with local changes.
- That the relay's deployed script equals the recorded hash at check time. Spike 1 checked it through the Cloudflare API, but no command without Cloudflare credentials can.
- Pairing over mobile data, following, steering and answering cards on the real phone. Only the user can do this; the check proves only that the confirmation is recorded.
- How the icon looks.

## Left out

- A new relay scenario or redeploy: the relay already runs the current code, and the existing relay scenario guards it.
- A desktop release command, signing or notarizing the desktop: AC #3 only needs a desktop build with phone access on the user's Mac.
- The local archive and upload command: replaced by Xcode Cloud (user decision); local uploads would block Xcode Cloud's build numbers.
- Creating the Xcode Cloud workflow through the API: connecting GitHub needs the user in Xcode or App Store Connect.
- Running tests on Xcode Cloud: the workflow only archives.
- Inviting testers from the command: the group already has the testers; task 5.3 covers the fallback once.
- Any further encryption declaration work: the user decided on `ITSAppUsesNonExemptEncryption` false.
- iPhone-only device family: it would change the product; the four orientations keep today's behaviour.
