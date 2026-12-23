## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Check that `withWorkflowTab` and `effectiveWorkbenchView` exist in `apps/desktop/src/features/workbench/workbench-state.ts` (TASK-244.3).
- [x] 0.2 Read `design.md` first. It has the names, the file paths and the code shapes. Use them as written.
- [x] 0.3 Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.

## 1. Intent model and main (Decisions 1 and 2)

- [x] 1.1 Create `apps/desktop/tests/unit/thread-intent.spec.ts` with "each kind of thread gets its intent" from `specs/thread-intent/spec.md`. See it fail.
- [x] 1.2 Create `apps/desktop/contracts/thread-intent.ts` with `ThreadIntent`, the two texts and `threadIntentOf`. Run the scenario's `Verified by` command.
- [x] 1.3 Create `apps/desktop/electron/workbench/thread-intent.ts` with `ThreadIntentIo` and `readThreadIntent`. Add a unit test in the same spec file that a lead and its worker get the same intent from a fake `io`.
- [x] 1.4 Add the IPC call `getThreadIntent` to `contracts/ipc.ts`, `electron/preload.ts`, `electron/ipc/register-desktop-ipc.ts` and `electron/main.ts`, as Decision 2 says. Run `pnpm --dir apps/desktop run typecheck`.

## 2. Workbench pinned tabs (Decision 3)

- [x] 2.1 In `apps/desktop/tests/unit/workbench-state.spec.ts`, write "layout rules put the intent tab first" from `specs/thread-intent/spec.md`, and change "a saved workflow tab is kept for workflow threads only and cannot be closed" to its new text in `specs/epic-workflow/spec.md`. See both fail.
- [x] 2.2 Change `contracts/workbench.ts`, `workbench-state.ts`, `use-workbench.ts` and `workbench.tsx` as Decision 3 says. Run both scenarios' `Verified by` commands, then the whole `apps/desktop/tests/unit/workbench-state.spec.ts`.

## 3. Intent panel and desktop e2e (Decision 4)

- [x] 3.1 Create `apps/desktop/tests/core/thread-intent.spec.ts` with the four e2e scenarios of `specs/thread-intent/spec.md`. Use a project extension with a scripted provider as the only model, like `tests/core/sidebar-quick-answers.spec.ts`; it logs each request to a file. Seed "Intent plain" with `seedNamedTextSessionFixture`. For "Intent empty", let that helper take an optional `userText` and write no user message when it is left out. For the lifecycle scenario, start the worktree thread like `tests/core/task-kind-chip.spec.ts`; the scripted model answers the first prompt with a `set_stage` tool call, and the worker comes from `runOrchestrationRuntimeTool` with `create_child_thread` and the prompt `Role: designer | Effort: low | Task: Intent demo\nSay hello.`. See them fail.
- [x] 3.2 Create `use-thread-intent.ts` and `intent-panel.tsx`, and draw the panel from `App.tsx`, as Decision 4 says. Run each scenario's `Verified by` command.
- [x] 3.3 Update the existing tests exactly as the "Existing tests move" item of the Risks section lists, and the two epic-workflow e2e scenarios in `specs/epic-workflow/spec.md`. Do not change the tests the "Tests that do not change" item names. Run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/workbench-tabs.spec.ts apps/desktop/tests/core/side-panel-tab-shortcuts.spec.ts apps/desktop/tests/core/mentions-diff.spec.ts apps/desktop/tests/core/side-panel-picker.spec.ts`, then the `Verified by` commands of both scenarios in `specs/epic-workflow/spec.md`, then `-g "workflow tab"` on `apps/desktop/tests/core/epic-workflow.spec.ts`.

## 4. Protocol (Decision 6)

- [x] 4.1 Create `crates/pi-remote-protocol/tests/intent.rs` with `the_intent_round_trips_and_a_snapshot_without_it_is_unchanged`. See it fail to compile.
- [x] 4.2 Add `IntentKind`, `ThreadIntent` and the two `intent` fields. Fix every `StateSnapshot`/`StateChange` struct literal (`rg "StateSnapshot \{|StateChange \{" crates`). Regenerate the generated types. Add the README line. Run the scenario's `Verified by` command, then `cargo test -p pi-remote-protocol`, then `pnpm check:rust`.

## 5. Desktop phone projection (Decision 5)

- [x] 5.1 In `apps/desktop/tests/unit/phone-view.spec.ts`, write both scenarios of `specs/desktop-remote-api/spec.md`. Give `fakeHost` in `phone-fake-host.ts` a `threadIntent` backed by the real `readThreadIntent` with a fake `io` whose task state the test can change. See them fail.
- [x] 5.2 Change `phone-projection.ts`, `phone-view.ts` and the phone host in main as Decision 5 says. Run both `Verified by` commands, then the whole `phone-view.spec.ts` and `phone-projection.spec.ts`.

## 6. Core, demo and iOS (Decisions 7, 8 and 9)

- [x] 6.1 Create `crates/pi-remote-core/tests/intent.rs` with both scenarios of the first requirement in `specs/remote-client-core/spec.md`. See them fail.
- [x] 6.2 Change `mirror.rs`, `view.rs`, `app.rs` and `images.rs` as Decision 7 says. Run both `Verified by` commands, then `cargo test -p pi-remote-core --test diagrams`.
- [x] 6.3 Write `the_demo_sends_each_kind_of_intent` and `the_demo_confirms_the_release_notes_understanding_while_open` in `crates/pi-remote-core/tests/demo.rs`, see them fail, then add the demo intents and the live confirm as Decision 8 says. Run both `Verified by` commands, then `cargo test -p pi-remote-core`, then `pnpm check:rust`.
- [x] 6.4 Create `apps/ios/PiUITests/DemoTests+Intent.swift` with the three tests named in `specs/ios-app/spec.md`, then `IntentSheet.swift` and the button in `ThreadScreen.swift` as Decision 9 says. Run each test's `Verified by` command only, then the LayoutTests command of "The Intent button keeps the layout and touch rules", then `node apps/ios/scripts/ios.mjs lint`. Never run the whole PiUITests or DesktopE2ETests suite.

## 7. Finish

- [x] 7.1 Run `pnpm lint` and `pnpm typecheck`. Run every scenario's `Verified by` command once more.
