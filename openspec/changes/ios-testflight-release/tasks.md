## 0. Start

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [ ] 0.2 Read `design.md` first. It has the names, texts, requests and paths. Use them as written. Never print the contents of the `.p8` key file or a token.
- [ ] 0.3 Run `pnpm install` once in the worktree.

## 1. Signing per configuration (Decision 1, `ios-app` delta)

- [ ] 1.1 Change `signing()` in `apps/ios/scripts/ios.mjs` to the delta scenario: `CODE_SIGN_ENTITLEMENTS` is `Pi/Pi.entitlements` in Debug and `Pi/PiRelease.entitlements` in Release, and both files hold exactly their one key and value. Run `node apps/ios/scripts/ios.mjs signing` and see it fail.
- [ ] 1.2 Add `apps/ios/Pi/PiRelease.entitlements` and change `apps/ios/project.yml` as in Decision 1. Run `node apps/ios/scripts/ios.mjs signing` until it passes, and update the `## Signing` section of `apps/ios/README.md` to say Debug is development and Release is production. Commit and push.

## 2. Release build fixes (Decisions 2, 3, 4 and 7)

- [ ] 2.1 File the encryption declaration exactly once, with the request in Decision 3, using a scratch script outside the worktree that signs the JWT as in Decision 5. First `GET /v1/appEncryptionDeclarations?filter[app]=6848133447`; if one exists, use it and do not POST. Read its id and `codeValue`. If there is no code, or Apple asks for documents, stop and report the response to the lead. Never file a second declaration.
- [ ] 2.2 Add to `info.properties` in `apps/ios/project.yml`: `ITSAppUsesNonExemptEncryption: true`, `ITSEncryptionExportComplianceCode: <codeValue>`, and `UISupportedInterfaceOrientations` with the four values of Decision 2.
- [ ] 2.3 Add `apps/ios/Pi/Assets.xcassets` with the icon made by the recipe in Decision 7, and `apps/ios/Pi/PrivacyInfo.xcprivacy` as in Decision 2.
- [ ] 2.4 Rewrite `errorText` in `apps/ios/Pi/Views/PairView.swift` as in Decision 4.
- [ ] 2.5 Run `node apps/ios/scripts/ios.mjs build`, `node apps/ios/scripts/ios.mjs signing`, `pnpm check:ios` and `node apps/ios/scripts/ios.mjs test`. All must pass. Commit and push.

## 3. Release commands (Decision 5)

- [ ] 3.1 Add `ascGet`, `testflight` and `testflight-status` to `apps/ios/scripts/ios.mjs` as in Decision 5, with the usage line and the header comment. Add `"ios:testflight": "node apps/ios/scripts/ios.mjs testflight"` to the root `package.json`.
- [ ] 3.2 Run `node apps/ios/scripts/ios.mjs testflight-status` and see it fail with `No build of app 6848133447 yet.` Run `node --test apps/ios/scripts/ios.test.mjs`. Commit and push.

## 4. Docs (Decision 8)

- [ ] 4.1 Write `apps/ios/scripts/release-docs.test.mjs` with the test `the readme lists every signing item and the repository holds no key`, and add it to `test:guards` in the root `package.json`. Run `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/release-docs.test.mjs "the readme lists every signing item and the repository holds no key"` and see it fail.
- [ ] 4.2 Write the `## TestFlight release` section of `apps/ios/README.md` as in Decision 8, with the declaration id and code from 2.1 and the placeholder icon note. Run the 4.1 check until it passes. Commit and push.

## 5. Upload to TestFlight

- [ ] 5.1 With a clean tree, run `pnpm ios:testflight`. If App Store Connect rejects the upload, read `/v1/apps/6848133447/buildUploads` with `ascGet`, fix the cause, commit, and upload again.
- [ ] 5.2 Run `node apps/ios/scripts/ios.mjs testflight-status` every few minutes until it passes, at most 60 minutes. If it stays in a state other than processing, report the state to the lead.
- [ ] 5.3 Read the testers of group `addc5103-559d-4712-926f-54a180088662` (`/v1/betaGroups/<id>/betaTesters`). If the user reports later that the TestFlight app does not show the build, send `POST /v1/betaTesterInvitations` for the tester with the address the user names, and the app `6848133447`.

## 6. Desktop build stamp (Decision 6)

- [ ] 6.1 Write `apps/desktop/scripts/check-running-build.mjs` as in Decision 6, and change `package:dir` in `apps/desktop/package.json`. Run the script and see it fail on the old app with `has no PiGuiCommit`. Commit and push.
- [ ] 6.2 Do steps 1 to 5 of "Where the build goes" in Decision 6: build in this worktree, verify the stamp and the addon, move the new app to `pi-gui.app.next` in the primary checkout's `apps/desktop/release/mac-arm64/`, rename the old app to `pi-gui.app.previous`, rename `pi-gui.app.next` to `pi-gui.app`. Never copy files over the running app, never delete `pi-gui.app.previous`, never touch the running process. Stop and report if `pi-gui.app.previous` already exists.

## 7. The user's test from the phone

- [ ] 7.1 Right after the swap, report to the lead that the build is in TestFlight (with its version) and the new desktop is in place. The lead asks the user to quit and reopen pi-gui (it pauses every running thread once), turn on `Settings -> Phone access`, install the build from TestFlight, pair over mobile data, follow a thread, steer it and answer a card, and to confirm.
- [ ] 7.2 When the lead passes on the user's confirmation, append to the TASK-360.10 notes with the backlog tool `task_edit`: `Dogfooding confirmed by the user on <yyyy-mm-dd>: TestFlight build <version> installed on the iPhone, paired with the desktop over mobile data, followed a thread, steered it and answered a card.` Add any problem the user reported on the next line.
- [ ] 7.3 Run `node apps/desktop/scripts/check-running-build.mjs` and `git grep -q -F "Dogfooding confirmed by the user" jk -- "backlog/tasks/task-360.10 - *"`. Both must pass.

## 8. Finish

- [ ] 8.1 Run `node plugins/lifecycle/bin/check.mjs apps/relay/test/deploy.test.mjs "the deployed run records a live smoke run of the current bundle in production mode"` and `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 5`. If the first fails because relay code changed on `jk`, redeploy through the Cloudflare MCP tools as the relay README describes, record it there, and run both again.
- [ ] 8.2 Run `openspec validate ios-testflight-release --strict`, `pnpm check`, and every `Verified by` command of this change. Review the diff for dead code and duplicate paths. If any file under `apps/ios/Pi`, `apps/ios/project.yml`, `crates/pi-remote-core` or `crates/pi-remote-protocol` changed after step 5, upload again (5.1, 5.2). If any desktop path of Decision 6 changed after step 6.2, report to the lead before rebuilding: a second swap needs `pi-gui.app.previous` handled, which only the user decides. Commit and push.
