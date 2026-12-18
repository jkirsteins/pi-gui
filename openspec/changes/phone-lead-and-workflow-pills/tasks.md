## 0. Start

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Check that `crates/pi-remote-core/tests/task_threads.rs` and `apps/ios/Pi/Views/TaskPillRow.swift` exist (TASK-360.39).
- [x] 0.2 Read `design.md` first. It has the rule, the demo threads, the names and the file paths. Use them as written.
- [x] 0.3 Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push. Commit and push after every scenario that passes.

## 1. Core (Decision 1)

- [x] 1.1 In `crates/pi-remote-core/tests/task_threads.rs`, write `lead_that_runs_a_workflow_shows_both_lists_in_one_row` from its scenario in `specs/remote-client-core/spec.md`. Reuse the file's helpers (`pill`, `lead`, `member`, `online`, `labels`). See it fail.
- [x] 1.2 Change `Mirror::pills_view` in `crates/pi-remote-core/src/mirror.rs` as Decision 1 shows. Run the new test's `Verified by` command, then `node scripts/check-cargo-test.mjs pi-remote-core task_threads lead_and_worker_show_the_same_pills` and `node scripts/check-cargo-test.mjs pi-remote-core task_threads workflow_pills_open_a_subtask_lead_with_its_own_pills`, then all of `cargo test -p pi-remote-core --test task_threads`, then `pnpm check:rust`.

## 2. Demo and UI test (Decisions 2 and 3)

- [x] 2.1 Add `demo-12`, `demo-13` and `demo-14` to `crates/pi-remote-core/src/demo.rs` as Decision 2 says. Run `cargo test -p pi-remote-core --test demo`.
- [x] 2.2 Create `apps/ios/PiUITests/DemoTests+Pills.swift` with `testLeadThatRunsAWorkflowShowsBothListsInOneRow` as Decision 3 says. Run its `Verified by` command only. Never run the whole PiUITests or DesktopE2ETests suite.

## Review fix round 1

- [x] R1.1 Rule 3 (a check misses a failure the review bar covers: "the same row for its worker"). The worker step checks pill ids but not labels, so a worker row with wrong labels passes. Test-only fix. Product code and the scenario text stay the same.
  - In `crates/pi-remote-core/tests/task_threads.rs`, in `lead_that_runs_a_workflow_shows_both_lists_in_one_row`, right after `assert_eq!(pill_ids(&shell), ids(&["L", "D", "H", "S1", "S2"]));` in the step that opens `D`, add:
    `assert_eq!(labels(&shell), ids(&["Lead", "Designer", "Check docs", "TASK-9.1", "TASK-9.2"]));`
  - In `apps/ios/PiUITests/DemoTests+Pills.swift`, in `testLeadThatRunsAWorkflowShowsBothListsInOneRow`, after `XCTAssertTrue(subtask.exists)` in the step after `designer.tap()`, add:
    `XCTAssertEqual(lead.label, "Lead")` and `XCTAssertEqual(subtask.label, "TASK-40.1")`.
  - Prove the core assertion bites: in a scratch copy (never in the worktree), make `pills_view` relabel workflow pills to their ids only when the open summary has `task_lead`. The new assertion fails there and passes on the real code.
  - Run `node scripts/check-cargo-test.mjs pi-remote-core task_threads lead_that_runs_a_workflow_shows_both_lists_in_one_row` and `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testLeadThatRunsAWorkflowShowsBothListsInOneRow`. Commit and push.
