## Context

TASK-360.10 starts dogfooding: the user installs the iOS app from TestFlight and drives the rest of the epic from the phone. The pieces:

- The iOS app (`apps/ios`, xcodegen spec `project.yml`, script `apps/ios/scripts/ios.mjs`). It has `build`, `test`, `signing`, `record-app-attest`, `guardrails` and `lint`, but no release command.
- The App Store Connect app record exists: app id `6848133447`, name "PadPi", bundle id `me.kirsteins.pi`, SKU `pi-gui`. It has an internal beta group "Internal" (`addc5103-559d-4712-926f-54a180088662`, `hasAccessToAllBuilds: true`) with the user's two addresses as testers.
- The App Store Connect API key `3VV9UBJX9L` (issuer `7c4a2934-306b-4167-b087-30af3e9dea1c`) at `~/.appstoreconnect/private_keys/AuthKey_3VV9UBJX9L.p8`. It belongs to an account with the Admin role.
- The hosted relay at `wss://pi-relay.kirsteins.me`.
- The packaged desktop app the user runs: `/Users/janis.kirsteins/Projects/pi-gui/apps/desktop/release/mac-arm64/pi-gui.app` (built 2026-12-16 21:22, signed with Apple Development, no record of its commit).

The model for the release command is the user's `~/Projects/ragetetris/tools/ios/testflight.sh`. Note: ragetetris actually uploaded through Xcode Cloud. Its local script was only used to export. So the local upload path was not proven before this design; the spikes below prove it up to the upload.

## Goals / Non-Goals

Goals: one command uploads a build that App Store Connect accepts with no manual step; a check proves the build is processed and available to internal testers; a stamped desktop build with phone access runs on the user's Mac; docs list every signing item and key; the user's confirmation is recorded.

Non-goals: app features, the relay protocol, desktop phone-access behaviour, CI, Xcode Cloud, App Store submission (TASK-360.14), a desktop release pipeline.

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

`xcrun altool --validate-app` on an exported IPA showed four errors (spike 4). The fixes, all proven by a second validation (spike 5) except the compliance code:

- **App icon.** Add `Pi/Assets.xcassets/Contents.json` (`{"info":{"author":"xcode","version":1}}`) and `Pi/Assets.xcassets/AppIcon.appiconset/` with `AppIcon.png` and this `Contents.json`: `{"images":[{"filename":"AppIcon.png","idiom":"universal","platform":"ios","size":"1024x1024"}],"info":{"author":"xcode","version":1}}`. xcodegen already sets `ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon`. Make `AppIcon.png` from the desktop icon with the recipe in Decision 7. It is 1024x1024, RGB, no alpha.
- **Orientations.** Add to `info.properties`: `UISupportedInterfaceOrientations` with `UIInterfaceOrientationPortrait`, `UIInterfaceOrientationPortraitUpsideDown`, `UIInterfaceOrientationLandscapeLeft`, `UIInterfaceOrientationLandscapeRight`. The target builds for iPhone and iPad (`TARGETED_DEVICE_FAMILY = 1,2`), and iPad multitasking needs all four. This keeps today's behaviour: without the key the app already rotates.
- **Privacy manifest.** Add `Pi/PrivacyInfo.xcprivacy`: `NSPrivacyTracking` false, empty `NSPrivacyTrackingDomains` and `NSPrivacyCollectedDataTypes`, and one `NSPrivacyAccessedAPITypes` entry: `NSPrivacyAccessedAPICategoryFileTimestamp` with reason `C617.1`. The statically linked Rust core references `_fstat` (spike 4b), which is on Apple's required-reason list. No other listed symbol or API appears in the binary.
- **Purpose strings.** The app links VisionKit for the camera and already has `NSCameraUsageDescription`. DeviceCheck, Network and Security need none. Validation found no missing purpose string (ASC error 90683 did not appear).
- **Export compliance.** Add `ITSAppUsesNonExemptEncryption: true` and `ITSEncryptionExportComplianceCode: <code>`. The app implements Noise (`Noise_IK_25519_ChaChaPoly_BLAKE2s`, Rust crate `snow`), which is standard encryption outside Apple's operating system. With `true` and no code, validation fails with error 90592, so the code is required. See Decision 3.

### 3. The export compliance declaration (one time, App Store Connect API)

The user decided the answers on 2026-12-16. The implementer files exactly one app encryption declaration with the API, reads its `codeValue`, and commits it in `project.yml` as `ITSEncryptionExportComplianceCode`. The code is not secret. Never file a second declaration: first run `GET /v1/appEncryptionDeclarations?filter[app]=6848133447`, and if it returns one, use that one and do not POST. Request (with the JWT of Decision 5):

```
POST /v1/appEncryptionDeclarations
{"data":{"type":"appEncryptionDeclarations",
  "attributes":{
    "appDescription":"Noise protocol with X25519, ChaCha20-Poly1305 and BLAKE2s, for end-to-end encryption between the phone and the user's desktop.",
    "containsProprietaryCryptography":false,
    "containsThirdPartyCryptography":true,
    "availableOnFrenchStore":false},
  "relationships":{"app":{"data":{"type":"apps","id":"6848133447"}}}}}
```

Then `GET /v1/appEncryptionDeclarations/<id>?fields[appEncryptionDeclarations]=codeValue,appEncryptionDeclarationState`. If the response has no `codeValue`, or the state or response asks for documents, the implementer stops and reports the response to the lead. It never uploads a document and never files another declaration. The declaration id and the code go in the README (Decision 8). `availableOnFrenchStore: false` is for now; TASK-360.14 revisits it before the App Store.

Spike 7 proved the key may create declarations (the request reached field validation, not a permission error). Creating a real one was not done in design, because it writes to the user's account. Whether a declaration without documents gets its `codeValue` at once is the one untested assumption.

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

### 5. `ios.mjs testflight` and `ios.mjs testflight-status`

Both live in `apps/ios/scripts/ios.mjs`, with these shared constants: `ascAppId = "6848133447"`, `ascKeyId = process.env.ASC_KEY_ID ?? "3VV9UBJX9L"`, `ascIssuerId = process.env.ASC_ISSUER_ID ?? "7c4a2934-306b-4167-b087-30af3e9dea1c"`, `ascKeyPath = path.join(os.homedir(), ".appstoreconnect", "private_keys", \`AuthKey_${ascKeyId}.p8\`)`. Both fail with `The App Store Connect API key is missing: <path>` when the file is missing. Nothing prints the file's contents or the token.

`ascGet(apiPath)`: makes an ES256 JWT with `node:crypto` only (spike 8): header `{"alg":"ES256","kid":<key id>,"typ":"JWT"}`, payload `{"iss":<issuer>,"iat":<now>,"exp":<now+1200>,"aud":"appstoreconnect-v1"}`, signature `crypto.sign("sha256", body, { key: crypto.createPrivateKey(<file>), dsaEncoding: "ieee-p1363" })`, all base64url. It calls `fetch("https://api.appstoreconnect.apple.com" + apiPath)` with `Authorization: Bearer <jwt>` and returns the JSON, or fails with the HTTP status and the `errors[].detail` texts.

`testflight` (root script `"ios:testflight": "node apps/ios/scripts/ios.mjs testflight"`):

1. Fail with `Commit or stash your changes first: the build must match a commit.` when `git status --porcelain --untracked-files=no` prints anything.
2. Fail when the key file is missing.
3. `await generateCore()`, then `xcodegen generate --quiet` in `apps/ios`.
4. Out folder `target/ios-release`: remove it and make it again. Build number: the UTC time as `yyyyMMddHHmm`.
5. Run `xcodebuild archive -project apps/ios/Pi.xcodeproj -scheme Pi -configuration Release -destination generic/platform=iOS -archivePath target/ios-release/Pi.xcarchive -derivedDataPath target/ios-release/dd -skipPackagePluginValidation -allowProvisioningUpdates -authenticationKeyPath <p8> -authenticationKeyID <id> -authenticationKeyIssuerID <issuer> CURRENT_PROJECT_VERSION=<build number>`. Fail on a non-zero exit, and on any line that `swiftWarningPattern(iosDir)` matches, as `buildApp` does.
6. Read the archived app's entitlements: `codesign -d --entitlements - --xml target/ios-release/Pi.xcarchive/Products/Applications/Pi.app`, convert with `plutil -convert json -o - -`. Fail unless `com.apple.developer.devicecheck.appattest-environment` is `production`.
7. Write `target/ios-release/ExportOptions.plist`: `method` `app-store-connect`, `destination` `upload`, `teamID` `FN5YR78T7X`, `signingStyle` `automatic`, `uploadSymbols` true, `manageAppVersionAndBuildNumber` false, `testFlightInternalTestingOnly` true.
8. Run `xcodebuild -exportArchive -archivePath target/ios-release/Pi.xcarchive -exportPath target/ios-release/export -exportOptionsPlist target/ios-release/ExportOptions.plist -allowProvisioningUpdates` with the same three key flags. Fail on a non-zero exit.
9. Print `ok: uploaded build <build number>. App Store Connect processes it in about 5 to 30 minutes; then run node apps/ios/scripts/ios.mjs testflight-status.`

`testflight-status` (scenario "The newest uploaded build..."):

1. `ascGet("/v1/builds?filter[app]=6848133447&sort=-uploadedDate&limit=1&include=buildBetaDetail&fields[builds]=version,uploadedDate,processingState,buildBetaDetail&fields[buildBetaDetails]=internalBuildState")` (query proven in spike 8).
2. Fail with `No build of app 6848133447 yet. Upload errors show at /v1/apps/6848133447/buildUploads.` when `data` is empty.
3. Fail with `Build <version> is <processingState>, not VALID.` unless `processingState` is `VALID`.
4. Fail with `Build <version> is <internalBuildState> for internal testers, not IN_BETA_TESTING.` unless the included `buildBetaDetails` has `internalBuildState` `IN_BETA_TESTING`. `MISSING_EXPORT_COMPLIANCE` lands here.
5. Read `git log -1 --format=%cI -- apps/ios/Pi apps/ios/project.yml crates/pi-remote-core crates/pi-remote-protocol` in the repository root. Fail with `Build <version> was uploaded before the newest app commit <date>.` unless `Date.parse(uploadedDate)` is later.
6. Print `ok: build <version> is VALID and IN_BETA_TESTING for internal testers` and exit 0.

The usage line of `ios.mjs` and the header comment get the two commands.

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

A short intro and the commands (`pnpm ios:testflight`, `node apps/ios/scripts/ios.mjs testflight-status`), then a table with one row per item: what it is, where it lives, who makes it.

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

Then: upload errors show at `/v1/apps/6848133447/buildUploads`; the "Internal" group gets every build; the Swift 6.4 crash note (Decision 4). Then a `### Dogfood setup` part: the relay (`wss://pi-relay.kirsteins.me`, check with the relay's deployed-run test and `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 5`), the desktop (`pnpm --filter @pi-gui/desktop package:dir`, the `PiGuiCommit` stamp, the swap of Decision 6 into `apps/desktop/release/mac-arm64/pi-gui.app` with the rollback copy `pi-gui.app.previous`, `node apps/desktop/scripts/check-running-build.mjs`, `Settings -> Phone access`).

The section also records the declaration id and the export compliance code from Decision 3, and says the app icon is a placeholder (the desktop pi icon) until TASK-360.14, where the user chooses the final icon. The icon is the one file `Pi/Assets.xcassets/AppIcon.appiconset/AppIcon.png`; replacing that file swaps it.

`apps/ios/scripts/release-docs.test.mjs` has one test, `the readme lists every signing item and the repository holds no key`. It reads the section from `## TestFlight release` to the next `## ` heading, and asserts each text of the scenario is in it. It lists tracked files with `git ls-files -z` and asserts none ends in `.p8`, `.p12`, `.cer` or `.mobileprovision`. It runs `git grep -l -F <marker>` and asserts no output, where the marker is built as `"PRIVATE " + "KEY-----"` so the test file does not hold it. Add the file to the `test:guards` list in the root `package.json`.

### 9. Relay: no change

Spike 1: `pnpm relay:deploy --dry-run --outdir` on the current code gives a `worker.js` with SHA-256 `c1ee205e2c3380727a6e010de7495f13d215da4bbba19a156d06234c4730e337`. The script deployed on Cloudflare (read through the Cloudflare API, the multipart part `worker.js`) has the same SHA-256, and the one `ROOM` binding. The last record in `apps/relay/README.md` is the same hash. The live smoke passed. The existing scenario "the deployed run records a live smoke run of the current bundle in production mode" of the `relay` capability passes and stays the guard. If a relay source change lands on `jk` before this task ends, the implementer redeploys through the Cloudflare MCP tools as the relay README describes, never with `wrangler login` or `wrangler deploy`.

## Risks / Trade-offs

- [The declaration has no code at once, or Apple asks for documents] -> The implementer stops at task 2.1 and reports. The lead asks the user. No second declaration is filed.
- [The build stays in `MISSING_EXPORT_COMPLIANCE` or `processingState` `INVALID`] -> `testflight-status` fails and names the state. The implementer reads `/v1/apps/6848133447/buildUploads` and the email from App Store Connect, fixes, and uploads a new build.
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

## Review bar

The checks prove:

- The Debug and Release signing settings and both entitlement files (`ios.mjs signing`).
- That App Store Connect accepted the newest build, processed it, cleared it for internal testers (which needs the export compliance answer), and that it is newer than the app's code (`testflight-status`). This also proves the icon, orientations, privacy manifest and compliance code were enough, because App Store Connect rejects the upload otherwise.
- That pi-gui runs from the primary checkout's `release/mac-arm64/pi-gui.app` and was reopened after the swap, and that this app has the phone addon and was built from a commit whose desktop, packages, bridge, protocol and lifecycle files equal `HEAD` (`check-running-build.mjs`).
- The docs list and the absence of key files and private key text in tracked files.
- That the user's confirmation is in the task notes.

They leave out, as accepted risks:

- That the uploaded build really carries the production App Attest entitlement. `testflight` checks it before upload, but no scenario check reads it from App Store Connect. The user's pairing through the hosted relay exercises it.
- That the build was made from a clean tree of exactly that commit. The check compares dates only.
- That the desktop was built from a clean tree. The stamp is `HEAD`, even with local changes.
- That the relay's deployed script equals the recorded hash at check time. Spike 1 checked it through the Cloudflare API, but no command without Cloudflare credentials can.
- Pairing over mobile data, following, steering and answering cards on the real phone. Only the user can do this; the check proves only that the confirmation is recorded.
- How the icon looks.

## Left out

- A new relay scenario or redeploy: the relay already runs the current code, and the existing relay scenario guards it.
- A desktop release command, signing or notarizing the desktop: AC #3 only needs a desktop build with phone access on the user's Mac.
- An `export-only` mode, a dry run and automatic build numbers from App Store Connect: nobody asked.
- Waiting for processing inside `testflight`: processing takes minutes; `testflight-status` is rerun instead.
- Inviting testers from the command: the group already has the testers; task 5.3 covers the fallback once.
- Answering the French encryption question for the App Store: TASK-360.14.
- iPhone-only device family: it would change the product; the four orientations keep today's behaviour.
