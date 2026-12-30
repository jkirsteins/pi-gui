## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the names, texts, requests and paths. Use them as written. Never print the contents of the `.p8` key file or a token.
- [x] 0.3 Run `pnpm install` once in the worktree.

## 1. Signing per configuration (Decision 1, `ios-app` delta)

- [x] 1.1 Change `signing()` in `apps/ios/scripts/ios.mjs` to the delta scenario. See it fail.
- [x] 1.2 Add `apps/ios/Pi/PiRelease.entitlements`, change `apps/ios/project.yml`, update the README's `## Signing`. Commit and push.

## 2. Release build fixes (Decisions 2, 3, 4 and 7)

- [x] 2.1 An encryption declaration was filed once (`76f822d9-7101-4c1a-a5a8-ca120617619a`). It stays untouched; call the declaration API no more.
- [x] 2.2 Add `ITSAppUsesNonExemptEncryption: true` and the four orientations.
- [x] 2.3 Add the icon and the privacy manifest.
- [x] 2.4 Rewrite `errorText` in `PairView.swift`.
- [x] 2.5 Run `build`, `signing`, `pnpm check:ios` and `test`. Commit and push.

## 3. Docs test and desktop check (done in build)

- [x] 3.1 `apps/ios/scripts/release-docs.test.mjs` and the first `## TestFlight release` section.
- [x] 3.2 `apps/desktop/scripts/check-running-build.mjs` and the `package:dir` stamp.

## 3a. First, right now: open Xcode for the user (the user is waiting)

- [x] 3a.1 In `apps/ios/project.yml` set `ITSAppUsesNonExemptEncryption: false` (Decision 2). Do 5.1 and the `generate` command of 4.1 first, run `node apps/ios/scripts/ios.mjs generate`, commit and push, then run `open apps/ios/Pi.xcworkspace` and report to the lead with the steps of Decision 10 (task 8.1). Do the rest of section 4 to 7 after that.

## 4. Drop the local upload, add `generate` (Decision 5)

- [x] 4.1 In `apps/ios/scripts/ios.mjs`, remove the local archive and upload body of `testflight` and everything only it uses. Add `ascRequest`, `ascAll`, `findWorkflow` and the `generate` command as in Decision 5. Update the usage line and the header comment.
- [x] 4.2 In `apps/ios/project.yml`, add `MARKETING_VERSION` and `CURRENT_PROJECT_VERSION` and the two `$(...)` Info.plist values as in Decision 5. Run `node apps/ios/scripts/ios.mjs generate` and `node apps/ios/scripts/ios.mjs build`; check the generated `Pi/Info.plist` holds `$(MARKETING_VERSION)` and `$(CURRENT_PROJECT_VERSION)`.

## 5. Xcode Cloud files (Decision 5)

- [x] 5.1 Add `apps/ios/Pi.xcworkspace/contents.xcworkspacedata` and `apps/ios/ci_scripts/ci_post_clone.sh` (mode 755, `git update-index --chmod=+x`) as written in Decision 5. Add `/apps/ios/Pi.xcworkspace/xcuserdata/` to `.gitignore`.
- [x] 5.2 Prove the script as in spike 13: `git archive HEAD` into a new folder under `/tmp`, then run it there with `env -i HOME=<new empty folder> USER=$USER PATH=/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin CI_PRIMARY_REPOSITORY_PATH=<that folder> bash apps/ios/ci_scripts/ci_post_clone.sh`. It must exit 0. Then `xcodebuild -list -workspace <folder>/apps/ios/Pi.xcworkspace` must list the scheme `Pi`. Delete the `/tmp` folders afterwards.

## 6. Release commands (Decision 5)

- [x] 6.1 Write the new `testflight` and `testflight-status` as in Decision 5.
- [x] 6.2 Run `node apps/ios/scripts/ios.mjs testflight-status` and see it fail with `No Xcode Cloud product for PadPi yet.` Run `node --test apps/ios/scripts/ios.test.mjs`. Commit and push.

## 7. Docs (Decision 8)

- [x] 7.1 Update `release-docs.test.mjs` to the changed docs scenario. See it fail.
- [x] 7.2 Rewrite the `## TestFlight release` section of `apps/ios/README.md` as in Decision 8: remove the local upload text, add Xcode Cloud (workspace, `ci_post_clone.sh`, the workflow steps of Decision 10, GitHub access, build numbers), the `ITSAppUsesNonExemptEncryption` false setting and one line with the existing declaration id. Run the check until it passes. Commit and push.

## 7a. Workflow by id (Decisions 5 and 10)

- [x] 7a.1 Add `apps/ios/xcode-cloud.json`. Change `findWorkflow` to read the id from it, and add `workflowProblems`, used by `testflight` and `testflight-status` as in Decision 5. Change the README's workflow steps to Decision 10 and say every push to jk goes to TestFlight. Change the docs test to the changed docs scenario. Run `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/release-docs.test.mjs "the readme lists every signing item and the repository holds no key"` and `node apps/ios/scripts/ios.mjs testflight-status` (it may fail only for a missing successful run; report any workflow difference to the lead). Commit and push.

## 8. The user creates the workflow (Decision 10)

- [x] 8.1 Run `node apps/ios/scripts/ios.mjs generate` in this worktree, make sure the branch is pushed, and run `open apps/ios/Pi.xcworkspace`. Report to the lead with the steps of Decision 10 and the branch `pi/task-360-10-testfl-8f71eb`. Wait for the lead.

## 9. Upload through Xcode Cloud

- [x] 9.1 Run `pnpm ios:testflight`. If the run fails or App Store Connect refuses the build, stop and report the exact error to the lead. Never upload a build from this Mac.
- [x] 9.2 When `pnpm ios:testflight` passes, run `node apps/ios/scripts/ios.mjs testflight-status`. It must pass. Never upload a build from this Mac.
- [x] 9.3 Read the testers of group `addc5103-559d-4712-926f-54a180088662`. If the user reports later that the TestFlight app does not show the build, send `POST /v1/betaTesterInvitations` for the tester with the address the user names, and the app `6848133447`.

## 10. Desktop swap (Decision 6)

- [x] 10.1 Do steps 1 to 5 of "Where the build goes" in Decision 6: build in this worktree, verify the stamp and the addon, move the new app to `pi-gui.app.next` in the primary checkout's `apps/desktop/release/mac-arm64/`, rename the old app to `pi-gui.app.previous`, rename `pi-gui.app.next` to `pi-gui.app`. Never copy files over the running app, never delete `pi-gui.app.previous`, never touch the running process. Stop and report if `pi-gui.app.previous` already exists.

## 11. The user's test from the phone

- [x] 11.1 Right after the swap, report to the lead that the build is in TestFlight (with its version) and the new desktop is in place. The lead asks the user to quit and reopen pi-gui (it pauses every running thread once), turn on `Settings -> Phone access`, install the build from TestFlight, pair over mobile data, follow a thread, steer it and answer a card, and to confirm.
- [x] 11.2 When the lead passes on the user's confirmation, append to the TASK-360.10 notes with the backlog tool `task_edit`: `Dogfooding confirmed by the user on <yyyy-mm-dd>: TestFlight build <version> installed on the iPhone, paired with the desktop over mobile data, followed a thread, steered it and answered a card.` Add any problem the user reported on the next line.
- [x] 11.3 Run `node apps/desktop/scripts/check-running-build.mjs` and `git grep -q -F "Dogfooding confirmed by the user" jk -- "backlog/tasks/task-360.10 - *"`. Both must pass.

## 12. Finish

- [x] 12.1 Run `node plugins/lifecycle/bin/check.mjs apps/relay/test/deploy.test.mjs "the deployed run records a live smoke run of the current bundle in production mode"` and `node apps/relay/scripts/smoke.mjs wss://pi-relay.kirsteins.me --idle 5`. If the first fails because relay code changed on `jk`, redeploy through the Cloudflare MCP tools as the relay README describes, record it there, and run both again.
- [x] 12.2 Run `openspec validate ios-testflight-release --strict`, `pnpm check`, and every `Verified by` command of this change. Review the diff for dead code left from the local upload and for duplicate paths. If any file under `apps/ios/Pi`, `apps/ios/project.yml`, `crates/pi-remote-core` or `crates/pi-remote-protocol` changed after step 9, run `pnpm ios:testflight` again. If any desktop path of Decision 6 changed after step 10, report to the lead before rebuilding: a second swap needs `pi-gui.app.previous` handled, which only the user decides. Commit and push.

## Review fix round 1

No scenario text and no `Verified by` command changes. These are fixes and regression tests only.

- [x] R1.1 (accepted, rule 3: the check misses a failure the review bar covers, "every push to jk", reproduced: `workflowProblems` returns `[]` for a `jk` condition with `filesAndFoldersRule` `{mode:"START_IF_ANY_FILE_MATCHES", matchers:[{fileName:"README.md"}]}`). In `workflowProblems` in `apps/ios/scripts/ios.mjs`, extend the branch condition test: also push the existing text `The workflow does not start on every push to jk (and only jk).` unless `attributes.branchStartCondition.filesAndFoldersRule` is `null` or `undefined`. The live workflow has `null` (spike 16), so it still passes. Test: in `apps/ios/scripts/ios.test.mjs`, add `import { workflowProblems } from "./ios.mjs";` and the test `a jk branch condition limited to some files is a workflow problem`. It builds the attributes of spike 16 (enabled, container `apps/ios/Pi.xcworkspace`, patterns `[{"pattern":"jk","isPrefix":false}]`, `isAllMatch` false, `filesAndFoldersRule` null, manual `isAllMatch` true, one ARCHIVE action scheme Pi IOS INTERNAL_ONLY) and asserts `workflowProblems` returns `[]`. Then it sets `filesAndFoldersRule` to the rule above and asserts the result is exactly `["The workflow does not start on every push to jk (and only jk)."]`. The second assertion fails before the fix.
- [x] R1.2 (accepted, rule 2: a reachable trigger, a failed `git fetch` with a stale `origin/<branch>` equal to `HEAD`, breaks the invariant that the command builds only the pushed `HEAD`. The consequence is a cloud build and TestFlight upload of another commit, caught only after the upload. Reproduced: with `origin` pointing at a missing path, `git fetch` failed and the command went on to the workflow lookup). In `testflight` in `apps/ios/scripts/ios.mjs`, keep the result of `spawnSync("git", ["fetch", "origin", branch], { cwd: repoRoot, encoding: "utf8" })`. If `status !== 0`, call `fail(\`Could not fetch ${branch} from origin, so the pushed commit is unknown: ${stderr.trim()}\`)`before reading`origin/<branch>`. Test: in `apps/ios/scripts/ios.test.mjs`, add `testflight stops when it cannot fetch the branch`. Make a temporary folder with `apps/ios/scripts/`holding copies of`ios.mjs`and`swift-tools.mjs`. Run `git init -b work`, commit them, `git remote add origin <tmp>/missing`, `git update-ref refs/remotes/origin/work HEAD`. Run `node apps/ios/scripts/ios.mjs testflight`there with`HOME`set to the temporary folder. Assert exit code 1 and that stderr contains`Could not fetch work from origin`. Before the fix the command passes the push check and fails later on the missing `xcode-cloud.json`, so the stderr assertion fails. Delete the folder in `finally`.
- [x] R1.3 (accepted, rule 3: the docs scenario says no tracked file holds the marker. A staged marker hidden by a clean working copy is committed but not found, reproduced: `git grep` without `--cached` found nothing, `git grep --cached` found the file). In `apps/ios/scripts/release-docs.test.mjs`, add `"--cached"` after `"grep"` in the marker search, so it reads the index, which is what `git ls-files` also reads and what a commit records. Test: in the same file, add `the key-text search reads staged content`. Move the search arguments into a function `keyTextFiles(cwd)` in that file, used by both tests. In a temporary `git init` folder, write a file with the marker built from two strings, `git add` it, then overwrite the file with `clean`. Assert `keyTextFiles(<folder>)` returns that file name. It returns nothing before the fix. Delete the folder in `finally`.
- [x] R1.4 Run `node --test apps/ios/scripts/ios.test.mjs`, `node plugins/lifecycle/bin/check.mjs apps/ios/scripts/release-docs.test.mjs "the readme lists every signing item and the repository holds no key"` and `node apps/ios/scripts/ios.mjs testflight-status`. All must pass. Commit and push.
