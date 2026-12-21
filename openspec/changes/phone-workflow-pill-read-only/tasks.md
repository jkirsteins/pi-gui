## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.
- [x] 0.2 Read `design.md` first. It has the code, the names, the texts and the file paths. Use them as written.
- [x] 0.3 Run `pnpm install` once in the worktree if it has no `node_modules`.
- [x] 0.4 Sections 1 to 3 do not need TASK-228.1. Section 4 needs it. Do sections 1 to 3 first.

## 1. Core: Workflow pill and read-only (Decisions 2 and 3)

- [x] 1.1 In `crates/pi-remote-core/tests/task_threads.rs`, write `workflow_subtask_shows_a_workflow_pill_and_is_read_only` from its scenario in `specs/remote-client-core/spec.md`. Reuse the file's helpers (`pill`, `lead`, `member`, `online`, `marks`, `change`). Add `const WORKFLOW_NOTICE: &str = "Workflow subtasks are read-only. The Workflow Agent coordinates with them as necessary.";` next to `NOTICE`. See it fail.
- [x] 1.2 Change `workflow_pills_open_a_subtask_lead_with_its_own_pills`, `lead_that_runs_a_workflow_shows_both_lists_in_one_row` and `worker_is_read_only_and_chat_with_lead_opens_the_lead` to match their scenarios in `specs/remote-client-core/spec.md`. In the first, delete the checks after the `subscribe` for S1 except `assert_eq!(shell.view().thread.unwrap().id, "S1")`, and give I1 `workflow_thread` F. In the third, use `read_only.target` and check `read_only.button == "Chat with Lead"`.
- [x] 1.3 Change `ReadOnlyView` in `crates/pi-remote-core/src/view.rs` (Decision 3), `Mirror::pills_view` in `src/mirror.rs` (Decision 2), and `thread_allows` and `read_only` in `src/app.rs` (Decision 3). Fix every other use of `ReadOnlyView.lead` that the compiler reports.
- [x] 1.4 Run the `Verified by` command of each scenario in `specs/remote-client-core/spec.md`, then `cargo test -p pi-remote-core --test task_threads`, then `pnpm check:rust`.

## 2. Demo (Decision 5)

- [x] 2.1 Add `workflow_thread: Some("demo-8".into())` to `demo-6` and `demo-7` in `crates/pi-remote-core/src/demo.rs`. Run `cargo test -p pi-remote-core --test demo`.

## 3. iOS (Decisions 4 and 6)

- [x] 3.1 In `apps/ios/PiUITests/DemoTests.swift`, rewrite `testTaskPillsAndReadOnlyWorker` from the scenario "Workflow pills open the subtask lead, a worker pill is read-only, and Chat with Lead returns" in `specs/ios-app/spec.md`. Keep `openWorkflowAndCheckPills` and keep the final call to `checkOverflowingPillRow(app)`; that helper starts with `app.tapBack()` from the workflow thread, which is where the new steps end.
- [x] 3.2 In `apps/ios/PiUITests/DemoTests+Pills.swift`, change the last step of `testLeadThatRunsAWorkflowShowsBothListsInOneRow` (after `subtask.tap()`) to the scenario's last THEN. `lead` is `pill-demo-12`; after the tap its label is "Workflow".
- [x] 3.3 Change `ReadOnlyBox` in `apps/ios/Pi/Views/TaskPillRow.swift` and the read-only preview in `apps/ios/Pi/Views/ThreadScreen.swift` as Decision 4 says.
- [x] 3.4 Run the `Verified by` command of each scenario in `specs/ios-app/spec.md`, one at a time. Never run the whole PiUITests or DesktopE2ETests suite. Then run `node apps/ios/scripts/ios.mjs lint`.

## 4. Projection (Decision 1, needs TASK-228.1)

- [x] 4.1 Wait until TASK-228.1 (change `workflow-subtasks-read-only`) is merged into `jk`. Run `git fetch origin jk && git merge origin/jk`. Check that `readOnlyEntryOf` is exported from `apps/desktop/contracts/task-threads.ts` with the signature in `design.md`. If its name, signature or behaviour differ, stop and report to the lead.
- [x] 4.2 In `apps/desktop/tests/unit/phone-projection.spec.ts`, change "a workflow lists its subtask leads as pills and rows flag rolled-up running" as Decision 6 says. See it fail.
- [x] 4.3 Change `workflowFields` in `apps/desktop/electron/remote/phone-projection.ts` as Decision 1 says.
- [x] 4.4 Run the scenario's `Verified by` command in `specs/desktop-remote-api/spec.md`, then `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "subtask lead|task members|workflow with no started leads"`. All must pass. "the projection lists projects and threads with the mvp fields" already fails on `jk` before this change (see design.md); it is not part of this task.
- [x] 4.5 Change the doc comment of `ThreadSummary::workflow_thread` in `crates/pi-remote-protocol/src/envelope.rs` as Decision 1 says. Run `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`, then `cargo test -p pi-remote-protocol`.

## 5. Close

- [x] 5.1 Review the diff: the projection must not copy the read-only rule; it calls `readOnlyEntryOf`. The core must decide read-only only in `thread_allows` and `read_only`.
- [x] 5.2 Run `pnpm --filter @pi-gui/desktop run typecheck` and `pnpm check:rust` and fix what they report.
