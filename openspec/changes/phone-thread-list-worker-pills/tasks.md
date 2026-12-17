## 0. Start

- [x] 0.1 Wait until TASK-228's pull request (OpenSpec change `worker-pills`) is merged into `jk`. Then run `git fetch origin jk && git merge origin/jk`. Never rebase. Check that `apps/desktop/contracts/task-threads.ts` exists and exports `taskLeadOf` and `taskThreadsOf`, and that `ChildThreadLink` has `role`. If TASK-228 stalls or closes, stop and tell the lead; build no phone-only version.
- [x] 0.2 Read `design.md` first. It has the names, fields, texts and file paths. Use them as written.
- [x] 0.3 Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.

## 1. Protocol (Decision 1)

- [x] 1.1 In `crates/pi-remote-protocol/tests/generated.rs`, write `thread_summaries_carry_task_fields_and_read_without_them` from its scenario in `specs/remote-protocol/spec.md`. See it fail to compile or fail.
- [x] 1.2 Add `TaskThread` and the two `ThreadSummary` fields in `crates/pi-remote-protocol/src/envelope.rs`. Add the new fields to every `ThreadSummary` literal in the workspace (for example `crates/pi-remote-core/src/demo.rs` and `crates/pi-remote-core/tests/common/mod.rs`). Regenerate with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`. Run the scenario's `Verified by` command and `node scripts/check-cargo-test.mjs pi-remote-protocol generated generated_types_match_the_rust_envelope`.

## 2. Desktop projection (Decision 2)

- [x] 2.1 In `apps/desktop/tests/unit/phone-projection.spec.ts`, write `task members name their lead and the lead lists its pills` from its scenario in `specs/desktop-remote-api/spec.md`. Build the state directly: W with `kind: "worktree"` and `usesOpenSpec: true`, and `childThreadLinks` with `role` set for D, I and R. Mark R archived. See it fail.
- [x] 2.2 Implement Decision 2 in `projectThreads` in `apps/desktop/electron/remote/phone-projection.ts`. Run both `Verified by` commands of `specs/desktop-remote-api/spec.md` and the whole `apps/desktop/tests/unit/phone-projection.spec.ts` and `apps/desktop/tests/unit/phone-view.spec.ts`.

## 3. Core (Decision 3)

- [x] 3.1 Create `crates/pi-remote-core/tests/task_threads.rs` on the helpers of `crates/pi-remote-core/tests/common/mod.rs` and the style of `tests/mirror.rs`. Write the three tests of `specs/remote-client-core/spec.md`: `only_leads_and_other_threads_are_listed`, `lead_and_worker_show_the_same_pills` and `worker_is_read_only_and_chat_with_lead_opens_the_lead`. See them fail.
- [x] 3.2 Add `PillView`, `ReadOnlyView` and the `pills` and `read_only` fields of `ThreadView` in `crates/pi-remote-core/src/view.rs`. Implement the list rule and the lead row's running mark in `Mirror::projects_view` (`src/mirror.rs`), the pills and `read_only` in `RemoteCore::view` (`src/app.rs`), and `[false; 4]` in `Model::allowed` for a member. Run the three `Verified by` commands, then `pnpm check:rust`.
- [x] 3.3 Run `node scripts/check-cargo-test.mjs pi-remote-core typegen shell_types_generate_swift` and fix the generated Swift if it lists the view types.

## 4. iOS (Decisions 4 and 4a)

Simulator rule (user decision, 2026-12-17): run only the one focused UI test below with `--only`. Never run a whole suite (`PiUITests` or `DesktopE2ETests`). TASK-360.32 changes `ios.mjs test` to reuse one named simulator per worktree; merge `jk` once it lands. Until then each run creates and deletes a simulator, so keep simulator runs to a minimum: use `--no-build` after a successful `node apps/ios/scripts/ios.mjs build`.

- [x] 4.1 Add the demo task of Decision 4a to `crates/pi-remote-core/src/demo.rs`. Run `node scripts/check-cargo-test.mjs pi-remote-core demo demo_host_simulates_a_desktop_inside_the_core` and `node scripts/check-cargo-test.mjs pi-remote-core demo demo_approval_card_is_read_and_answered`.
- [x] 4.2 In `apps/ios/PiUITests/DemoTests.swift`, write `testTaskPillsAndReadOnlyWorker` from its scenario in `specs/ios-app/spec.md`. Use `launchDemo` and `app.element("thread-demo-5-title")` to open the lead. Find pills by `pill-demo-5`, `pill-demo-6` and `pill-demo-7`, and check selection with `isSelected`. Check order by the pills' `frame.minX`, and "above the composer field" by `frame.maxY` against `composer-field`'s `frame.minY`.
- [x] 4.3 Create `apps/ios/Pi/Views/TaskPillRow.swift` and draw it in `apps/ios/Pi/Views/ThreadScreen.swift` right above the composer when `pills` is not empty. Draw the read-only box in place of `ComposerBar` when `read_only` is set. Use the identifiers of Decision 4, `apps/ios/Pi/Theme/Theme.swift` and `Text(verbatim:)`.
- [x] 4.4 Run `node apps/ios/scripts/ios.mjs build`, `pnpm check:ios`, then the scenario's `Verified by` command (with `--no-build` while iterating, and once without it at the end).

## 5. Finish

- [x] 5.1 Run `pnpm check:rust` and the baseline checks in `docs/ci-baseline.md`. Fix what this change broke.
- [x] 5.2 Review the diff for unused code and duplicate paths. Commit and push.

## 6. Additions: grey rolled-up running and workflow pills (user decision, 2026-12-17)

The contract changed after sections 1 to 5 were built. Read `design.md` again: Decisions 1, 2, 3, 4 and 4a changed. Scenarios 1, 3 and 6 are reworded, and two scenarios are new: "A workflow lists its subtask leads as pills and rows flag rolled-up running" (desktop) and "The workflow's pills open a subtask lead with its own pills" (core). The simulator rule of section 4 still holds: run only `PiUITests/DemoTests/testTaskPillsAndReadOnlyWorker`.

- [x] 6.1 Protocol: add `rolled_up_running` to `TaskThread`, and `rolled_up_running`, `workflow_thread` and `workflow_threads` to `ThreadSummary`, with `is_false` (Decision 1). Extend `thread_summaries_carry_task_fields_and_read_without_them` to its reworded scenario. Update the `ThreadSummary` and `TaskThread` literals (a grep on 2026-12-17 finds them in `crates/pi-remote-protocol/tests/generated.rs`, `crates/pi-remote-protocol/tests/summary.rs`, `crates/pi-remote-core/src/demo.rs` (`summary`, `task_summary`, `task_thread`), `crates/pi-remote-core/tests/common/mod.rs`, `crates/pi-remote-core/tests/mirror.rs` and `crates/pi-remote-core/tests/task_threads.rs`); the compiler names any other. Regenerate the generated files. Run scenario 1's `Verified by` command and `generated_types_match_the_rust_envelope`.
- [x] 6.2 Desktop: in `apps/desktop/tests/unit/phone-projection.spec.ts`, write `a workflow lists its subtask leads as pills and rows flag rolled-up running` from its scenario. Build the state directly, with a `workflows` record whose `nodes` have `lead` refs. See it fail. Export `compareWorkflowNodes` from `apps/desktop/contracts/workflow-order.ts` (the current `compareNodes`) and use it there. Implement the `rolled_up_running` and workflow parts of Decision 2 in `projectThreads`. Run all three `Verified by` commands of `specs/desktop-remote-api/spec.md` and the whole `phone-projection.spec.ts` and `phone-view.spec.ts`.
- [x] 6.3 Core: rewrite `only_leads_and_other_threads_are_listed` to its reworded scenario 3, and write `workflow_pills_open_a_subtask_lead_with_its_own_pills` in `crates/pi-remote-core/tests/task_threads.rs`. See them fail. Add `ThreadIndicatorView::RunningRolledUp`, the mark rule, the `workflow_thread` list rule and the `workflow_threads` pill rule (Decision 3). Remove the old "running when any pill runs" rule from `Mirror::projects_view`. Run the four core `Verified by` commands, the typegen test and `pnpm check:rust`.
- [ ] 6.4 Demo and iOS: add the workflow `demo-8`, make `demo-5` its subtask lead with backlog task `TASK-30.1`, and make `demo-7` running with the `rolled_up_running` flags of Decision 4a. Run both cargo demo tests. Draw `.runningRolledUp` in `ThreadRowView.swift` and `TaskPillRow.swift`, and add the pill's `accessibilityValue` (Decision 4). Update `testTaskPillsAndReadOnlyWorker` to the reworded scenario: check `thread-demo-8-mark`'s label, open `thread-demo-8-title`, check `pill-demo-8` and `pill-demo-5` (and its `value`), tap `pill-demo-5`, check `pill-demo-7`'s `value`, then continue as before. Run `node apps/ios/scripts/ios.mjs build`, `pnpm check:ios`, then scenario 6's `Verified by` command once.
- [ ] 6.5 Review the diff for unused code and duplicate paths. Commit and push after each scenario that passes.

## 7. Pill row wider than the screen (user decision, 2026-12-17)

Start only after section 6 is done and the user approved the reopened design. Read design Decision 7. Its two scenarios are "The pill row gives the selected and needs-you pill indexes" (in `specs/remote-client-core/spec.md`) and "An overflowing pill row fades, scrolls the selected pill into view and points to an off-screen needs-you pill" (in `specs/ios-app/spec.md`). The simulator rule of section 4 still holds: the only UI test run is `PiUITests/DemoTests/testTaskPillsAndReadOnlyWorker`.

- [ ] 7.1 Core: in `crates/pi-remote-core/tests/task_threads.rs`, write `pill_row_gives_the_selected_and_needs_you_pill_indexes` from its scenario. See it fail. Add `selected_pill`, `first_waiting_pill` and `last_waiting_pill` to `ThreadView` and fill them in `RemoteCore::view`. Run its `Verified by` command, the typegen test and `pnpm check:rust`.
- [ ] 7.2 Demo: add `demo-9`, `demo-10` and `demo-11` of Decision 7 to `crates/pi-remote-core/src/demo.rs`. Run both cargo demo tests.
- [ ] 7.3 iOS: implement Decision 7 in `apps/ios/Pi/Views/TaskPillRow.swift`, keeping every pill identifier and value of Decisions 4 and 6. Append the overflow steps of the new scenario to the end of `testTaskPillsAndReadOnlyWorker`: go back to the list (`app.tapBack()`), open `thread-demo-9-title`, and check `pill-row`'s `value`, the pills' frames against `app.windows.firstMatch.frame`, the pills' `frame.midY`, and `pill-row-waiting-leading` and `pill-row-waiting-trailing`. Swipe the row with `app.element("pill-row").swipeLeft()` until `pill-demo-11` is hittable (at most 5 times), then tap it. Run `node apps/ios/scripts/ios.mjs build`, `pnpm check:ios`, then the test once.
- [ ] 7.4 Review the diff for unused code and duplicate paths. Commit and push after each scenario that passes.
