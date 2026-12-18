## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Check that `crates/pi-remote-protocol/src/lib.rs` has `SUPPORTED_VERSIONS` with `max: 3` and `UPLOADS_SINCE_VERSION` (pull request #192, TASK-360.34). If it still has `max: 2`, stop and tell the lead: the version numbers of Decision 1 depend on #192 merging first.
- [x] 0.2 Read `design.md` first. It has the names, fields, texts and file paths. Use them as written.
- [x] 0.3 Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.4 Testing rule (user decision, 2026-12-17): run only focused checks: the `Verified by` commands, cargo tests and desktop unit tests. No Electron e2e, no live relay, no screenshots, and only the one focused iOS UI test of `specs/ios-app/spec.md` (`--only`). Never run a whole suite (`PiUITests` or `DesktopE2ETests`); `ios.mjs test` reuses the worktree's simulator.

## 1. Protocol (Decision 1)

- [x] 1.1 Create `crates/pi-remote-protocol/tests/new_thread.rs` with `new_thread_messages_have_the_documented_json_and_older_json_is_unchanged` from its scenario in `specs/remote-protocol/spec.md`. Update `overlapping_ranges_agree_on_the_highest_common_version` in `tests/versions.rs` to its scenario. See both fail.
- [x] 1.2 Implement Decision 1 in `src/envelope.rs` and `src/lib.rs`. Add the new `Project` fields and `CommandResult.thread` to every literal in the workspace (for example `crates/pi-remote-core/src/demo.rs` and `crates/pi-remote-core/tests/common/mod.rs`; `cargo build --workspace --tests` lists the rest). Regenerate with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`. Update `README.md`. Run both `Verified by` commands of `specs/remote-protocol/spec.md`, `node scripts/check-cargo-test.mjs pi-remote-protocol generated generated_types_match_the_rust_envelope` and `node scripts/check-cargo-test.mjs pi-remote-protocol readme readme_documents_the_protocol_and_threat_model`.

## 2. Shared New thread input (Decision 2)

- [x] 2.1 Create `apps/desktop/contracts/model-runtime.ts` and `apps/desktop/contracts/new-thread.ts` as Decision 2 says. Move the functions, delete `apps/desktop/src/features/threads/task-kind-choice.ts`, and update every importer and `apps/desktop/tests/unit/task-kind-choice.spec.ts`.
- [x] 2.2 Change `useNewThreadController` to use `newThreadDefaults` and `newThreadStartInput`. Run `pnpm --dir apps/desktop exec tsc -p tsconfig.json --noEmit`, `pnpm --dir apps/desktop exec tsc -p tsconfig.electron.json --noEmit` and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/task-kind-choice.spec.ts`.

## 3. Projection (Decision 3)

- [x] 3.1 Update `the projection lists projects and threads with the mvp fields` in `apps/desktop/tests/unit/phone-projection.spec.ts` to its scenario in `specs/desktop-remote-api/spec.md`. Give P1 a runtime with an enabled extension whose `flagDetails` has `TASK_KIND_FLAG`, and `iconUrl: workspaceIconUrl("P1", "aaa-bbb")`. See it fail.
- [x] 3.2 Add `iconVersionFromUrl` to `apps/desktop/contracts/workspace-icon.ts` and implement Decision 3 in `projectThreads`. Run the scenario's `Verified by` command and the whole `apps/desktop/tests/unit/phone-projection.spec.ts` and `apps/desktop/tests/unit/phone-view.spec.ts`.

## 4. Start handler and store path (Decision 4)

- [x] 4.1 Create `apps/desktop/tests/unit/phone-start.spec.ts` with the two tests of the requirement "The phone starts a thread through the desktop's New thread path" and the test of "A phone start keeps every window where it is". Build the state directly and use a fake `PhoneStartHost`. For the store test, pass a fake workspace host `as never`, like `apps/desktop/tests/unit/worktree-sync.spec.ts`, with the members `startThreadFromPhone` reaches (`initialize`, `workspaceRefFromState`, `resolveExtensionFlags`, `worktreeManager.createWorktree` and `destroyWorktree`, `driver.syncWorkspace`, `driver.createSession`, `driver.generateThreadTitle`, `buildCreateSessionOptions`, `seedSession`, `recordExtensionFlags`, the pending auto title members, `refreshState`, `setActiveSession`, `sendMessageToSession`, `withError`); record every call. See them fail.
- [x] 4.2 Add `expectPhoneStartThread` to `request-validation.ts`, `commandResult` to `phone-commands.ts`, and `apps/desktop/electron/remote/phone-start.ts`. Route `start_thread` in `PhoneView.receive`. Run both `Verified by` commands and `apps/desktop/tests/unit/phone-commands.spec.ts`.
- [x] 4.3 Split `startThread` into `launchThread`, add `startThreadFromPhone`, and wire it through `app-store-workspace.ts`, `AppStore` and `main.ts` as Decision 4 says. Run the third `Verified by` command of the start requirements and both TypeScript checks of task 2.2.

## 5. Project icon pages (Decision 5)

- [x] 5.1 Create `apps/desktop/tests/unit/phone-icons.spec.ts` with `a project's icon is sent in pages and an svg icon goes as png`. Use a 100000-byte buffer that starts with the PNG signature for P1, the SVG text `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="red"/></svg>` for P2, a fake `readIcon` that returns stored bytes and calls the real `svgToPng` for P2, and decode the PNG header and first pixel with `node:zlib`. See it fail.
- [x] 5.2 Implement Decision 5: `WorkspaceIconOwner.readIcon`, `svgToPng`, `AppStore.phoneProjectIcon`, `projectIconMessage`, the `PhoneView` routing and the `main.ts` wiring. Run the scenario's `Verified by` command and `apps/desktop/tests/unit/phone-view.spec.ts`.

## 6. Core (Decisions 6 and 7)

- [x] 6.1 Create `crates/pi-remote-core/tests/new_thread.rs` on the helpers of `tests/common/mod.rs` with the three tests of `specs/remote-client-core/spec.md`: `a_start_sends_the_choices_and_opens_the_new_thread`, `a_refused_start_shows_the_error_and_opens_nothing` and `project_icons_load_in_pages_and_survive_thread_switches`. For the version 3 case, give the `FakeDesktop` the versions 1 to 3. See them fail.
- [x] 6.2 Implement Decision 6 in `view.rs`, `effects.rs`, `app.rs`, `connection.rs` and `mirror.rs`, and Decision 7 in `images.rs`. Run the three `Verified by` commands, `cargo test -p pi-remote-core` and `pnpm check:rust`.
- [x] 6.2a Write `demo_starts_threads_and_serves_a_project_icon` in `crates/pi-remote-core/tests/demo.rs`, see it fail, implement Decision 7a in `src/demo.rs`, and run its `Verified by` command and the existing `demo` tests.
- [x] 6.3 Run `node scripts/check-cargo-test.mjs pi-remote-core typegen shell_types_generate_swift` and commit the regenerated Swift types if it lists new view types.

## 7. iOS (Decision 8)

- [x] 7.1 Add `NewThreadSheet.swift` and `ProjectIcon.swift`, the "+" button and the project header icon in `ThreadListView.swift`, as Decision 8 says.
- [x] 7.0 Write `testNewThreadSheetAndProjectIcons` in `apps/ios/PiUITests/DemoTests.swift` from its scenario in `specs/ios-app/spec.md`, with `launchDemo`, `app.element(...)` and the identifiers of Decision 8. Read icon states with `value as? String`.
- [x] 7.2 Run `node apps/ios/scripts/ios.mjs build`, `pnpm check:ios`, then the scenario's `Verified by` command (with `--no-build` while iterating, once without it at the end). Run no other simulator test.

## 8. Finish

- [x] 8.1 Run `pnpm check:rust` and the baseline checks in `docs/ci-baseline.md` that do not need e2e. Fix what this change broke.
- [x] 8.2 Review the diff for unused code and duplicate paths. Commit and push.
