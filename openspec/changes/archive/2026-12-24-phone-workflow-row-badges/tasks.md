## 0. Setup

- [x] 0.1 Run `pnpm install` in the worktree. It has no `node_modules`, so the desktop unit tests cannot run without it.

## 1. Protocol: the summary carries an optional progress text

- [x] 1.1 In `crates/pi-remote-protocol/tests/generated.rs`, add `thread_summaries_carry_workflow_progress_and_read_without_it` as its scenario in `specs/remote-protocol/spec.md` says. Confirm it fails to compile before 1.2.
- [x] 1.2 In `crates/pi-remote-protocol/src/envelope.rs`, add to `ThreadSummary`, after `workflow_threads`, the field `pub workflow_progress: Option<String>` with the doc comment "The progress text of an epic workflow thread, as the desktop sidebar shows it." and `#[serde(default, skip_serializing_if = "Option::is_none")]`. Add `workflow_progress: None` to every `ThreadSummary` literal that lists all fields (`crates/pi-remote-core/src/demo.rs` `summary`, `crates/pi-remote-core/tests/common/mod.rs` `thread`, and any others the compiler names).
- [x] 1.3 Regenerate the TypeScript and Swift types: `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`.
- [x] 1.4 Run the scenario's `Verified by` command, then `cargo test -p pi-remote-protocol`. Commit with this change folder and push. Open a draft pull request with `--base jk`.

## 2. Desktop projection: a workflow thread carries the sidebar's text

- [x] 2.1 In `apps/desktop/tests/unit/phone-projection.spec.ts`, add the test "a workflow thread carries the sidebar's progress text" as its scenario in `specs/desktop-remote-api/spec.md` says. Build the state like the test "a workflow lists its subtask leads as pills and rows flag rolled-up running": workspace "main" with sessions F and P, a worktree workspace with session S, and one `WorkflowView` on F with nodes TASK-9.1 `merged`, TASK-9.2 `failed`, TASK-9.3 `running` with lead S, and TASK-9.4 `waiting`. Compare F's text with the `workflowProgress` of F's entry in `buildThreadSidebarModel(state).recencyOrder`. Then build a second state where TASK-9.3 is `merged`. Confirm the test fails.
- [x] 2.2 In `apps/desktop/electron/remote/phone-projection.ts`, where each `ThreadSummary` is built in `projectThreads`, add `...(entry.workflowProgress ? { workflow_progress: entry.workflowProgress } : {})`. Do not change `workflowFields`.
- [x] 2.3 Run the scenario's `Verified by` command, then `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts`. Commit and push.

## 3. Core: the row carries the text

- [x] 3.1 In `crates/pi-remote-core/tests/task_threads.rs`, add `workflow_rows_carry_the_progress_text_and_follow_changes` as its scenario in `specs/remote-client-core/spec.md` says. Use `online(...)` for the snapshot, then `shell.deliver(&mut desktop, &Message::StateChange(StateChange { threads: vec![...], ..change(1, 0) }))` and `change(2, 1)` for the two changes. Read the rows from `shell.view().projects[0].threads`. Confirm it fails to compile before 3.2.
- [x] 3.2 In `crates/pi-remote-core/src/view.rs`, add to `ThreadRow`, after `backlog_task`, `pub workflow_progress: Option<String>` with the doc comment "The progress text of a workflow thread; the row shows the Workflow tag when it is set.". In `crates/pi-remote-core/src/mirror.rs` `projects_view`, set `workflow_progress: t.workflow_progress.clone()`. Fix every other `ThreadRow` literal the compiler names.
- [x] 3.3 Run the scenario's `Verified by` command, then `cargo test -p pi-remote-core --test task_threads`, then `pnpm check:rust`. Commit and push.

## 4. iOS: the row draws the tag and the line

- [x] 4.1 In `crates/pi-remote-core/src/demo.rs`, set `workflow_progress: Some("1 of 2 merged - 1 needs you".into())` on the `demo-8` "Run epic TASK-30" summary, and `workflow_progress: Some("0 of 1 merged - 1 running".into())` on the `demo-12` "Plan the docs site" summary. Leave every other demo thread without it.
- [x] 4.2 In `apps/ios/PiUITests/DemoTests+Pills.swift`, add `testWorkflowRowsShowTheTagAndProgress` as its scenario in `specs/ios-app/spec.md` says. Before reading each row's parts, swipe up until `thread-<id>-title` is hittable, as `testLeadThatRunsAWorkflowShowsBothListsInOneRow` does (at most 3 swipes). For "right of the title or below it", use the same check as `testThreadListMirrorsTheSidebar` uses for the stage badge. For "on the same line", compare `midY` with accuracy 2. Confirm it fails.
- [x] 4.3 Do nothing to regenerate the Swift core types by hand: `node apps/ios/scripts/ios.mjs test` regenerates them into `apps/ios/generated` from `pi-remote-core` (`generateCore`), and they are not committed. The field shows in Swift as `thread.workflowProgress`.
- [x] 4.4 In `apps/ios/Pi/Views/ThreadRowView.swift`, change `ThreadRowView` as design.md says: the `badge` view becomes an `HStack(spacing: Theme.Space.xs)` holding the Workflow tag (when `thread.workflowProgress != nil`) and then the existing stage badge. The tag is `Text(verbatim: "Workflow")` with `Theme.Font.badge`, `.foregroundStyle(Theme.Palette.textStrong)`, `.lineLimit(1)`, `.padding(.horizontal, Theme.Space.sm - 2)`, `.overlay(Capsule().stroke(Theme.Palette.accent, lineWidth: 1))` and `.accessibilityIdentifier("thread-\(thread.id)-workflow")`. In `titleAndTask`, after the backlog task, add `if let progress = thread.workflowProgress { Text(verbatim: progress).font(Theme.Font.rowMeta).foregroundStyle(Theme.Palette.mutedSoft).lineLimit(1).accessibilityIdentifier("thread-\(thread.id)-progress") }`.
- [x] 4.5 Run the scenario's `Verified by` command. Then run, one at a time, `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testLeadThatRunsAWorkflowShowsBothListsInOneRow` and `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testWorkerPillsShowTheirModelMark`. Never run the whole PiUITests or DesktopE2ETests suite. Then run `node apps/ios/scripts/ios.mjs lint`. Commit and push.

## Review fix round 1

- [x] R1.1 (Finding 1, accepted. Blocking rule 2: a precise code argument with a reachable trigger. The reviewer's probe run also reproduces it.)
  - **Trigger:** any row with neither `stage` nor `workflow_progress`, for example demo-4 "Update dependencies", or any stage-less row from an older desktop.
  - **Broken invariant:** `specs/remote-client-core/spec.md` says "A row without it SHALL be drawn as before".
  - **Cause:** in `apps/ios/Pi/Views/ThreadRowView.swift`, `badge` is now an unconditional `HStack`. The old `@ViewBuilder` `if let stage` gave no view. An empty `HStack` is still a child of its parent stack, so the parent adds its spacing for it: `Theme.Space.sm` in the regular `HStack`, and `Theme.Space.xs` (4 pt) under the title in the accessibility-size `VStack`. The reviewer's probe measured a plain row at Accessibility 3 and 350 pt grow from 96 pt to 100 pt (exactly `Theme.Space.xs`), and at XXXL and 423 pt from 44 pt to 56.67 pt (the title wraps).
  - **Fix:** in `ThreadRowView`, mark `badge` with `@ViewBuilder` and wrap the existing `HStack(spacing: Theme.Space.xs) { ... }` in `if thread.workflowProgress != nil || thread.stage != nil { ... }`. Change nothing inside the `HStack` and nothing in `body` or `titleAndTask`. A row with no badge then gives no view, as before this change.
  - **Regression test:** in `apps/ios/PiUITests/DemoTests+Pills.swift`, add `testPlainRowAddsNoBadgeSpaceAtAccessibilitySize`. It does this:
    1. `let app = launchDemo(arguments: ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])`, as `DemoTests+NewThread.swift` line 125 does with `AccessibilityL`.
    2. `let title = app.element("thread-demo-4-title")` and `let row = app.element("thread-demo-4")`. `XCTAssertTrue(title.waitForExistence(timeout: 10))`. Swipe up until `title.isHittable`, at most 5 swipes.
    3. `XCTAssertGreaterThan(title.frame.height, 44, "the title is taller than the minimum row height")`, so the 44 pt minimum cannot hide the gap.
    4. `XCTAssertEqual(row.frame.maxY, title.frame.maxY, accuracy: 1, "a row with no stage and no progress ends at its title")`.
  - **Why the test fails before the fix:** demo-4 has no stage, no backlog task and no progress. At accessibility size its row is the `VStack(spacing: Theme.Space.xs) { titleAndTask; badge }`. The empty `HStack` adds 4 pt under the title, so `row.frame.maxY - title.frame.maxY` is 4. After the fix it is 0.
  - **Commands:** run `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testPlainRowAddsNoBadgeSpaceAtAccessibilitySize` and confirm it fails before the fix and passes after. Then run, one at a time, `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testWorkflowRowsShowTheTagAndProgress` and `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testLeadThatRunsAWorkflowShowsBothListsInOneRow`, then `node apps/ios/scripts/ios.mjs lint`. Commit this `tasks.md` with the fix, then push.
