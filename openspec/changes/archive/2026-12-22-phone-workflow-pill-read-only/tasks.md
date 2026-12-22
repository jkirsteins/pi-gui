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

## Review fix round 1

- [x] R1.1 Rule 2 (reachable trigger, broken invariant, material consequence). Trigger: the user pins an active subtask lead on the desktop. `nestThreads` (`apps/desktop/contracts/thread-groups.ts`, the line `if (child.session.pinnedAt && !child.taskMember) continue;`) does not nest a pinned lead under its workflow, so `workflowFields` builds no pill for it from `entry.children`. The lead still gets `workflow_thread` from `readOnlyEntryOf`, so the core hides its list row (`Mirror::projects_view`). Consequence: the phone cannot reach the lead or its workers at all. Reproduced in a scratch copy: with S1 pinned, S1 had `workflow_thread` "main:F" and F's pills were only `["main:F", "wt2:S2"]`.
  - Fix in `apps/desktop/electron/remote/phone-projection.ts`. The workflow's pills come from the workflow's nodes and the projection's live entries, not from the sidebar children:
    - Add a third parameter to `workflowFields`: `entryByKey: ReadonlyMap<string, ThreadListEntry>`. In `projectThreads`, call `...workflowFields(state, entry, entryByKey)`. `entryByKey` already exists there; it is built from `model.recencyOrder`, which holds no archived thread.
    - Delete the `leadOf` helper and the line `const nodes = leadOf(workflow);`.
    - Replace the start of the `pills` chain (`(entry.children ?? []).flatMap((child) => { const node = nodes.get(keyOfEntry(child)); return node ? [{ child, node }] : []; })`) with:
      ```ts
      const pills = workflow.nodes
        .flatMap((node) => {
          const child = node.lead
            ? entryByKey.get(
                sessionKey({ workspaceId: node.lead.workspaceId, sessionId: node.lead.sessionId }),
              )
            : undefined;
          return child ? [{ child, node }] : [];
        })
      ```
      Keep the `.sort(...)` and `.map(...)` after it unchanged.
  - Test: in `apps/desktop/tests/unit/phone-projection.spec.ts`, at the end of "a workflow lists its subtask leads as pills and rows flag rolled-up running", after `expect(calmFlow.rolled_up_running).toBe(true);`, add:
    ```ts
    const pinned = {
      ...state,
      workspaces: state.workspaces.map((entry) =>
        entry.id === "wt2"
          ? {
              ...entry,
              sessions: entry.sessions.map((item) =>
                item.id === "S2" ? { ...item, pinnedAt: iso(0) } : item,
              ),
            }
          : entry,
      ),
    } as DesktopAppState;
    const pinnedById = new Map(projectThreads(pinned).threads.map((thread) => [thread.id, thread]));
    expect(pinnedById.get("wt2:S2")?.workflow_thread).toBe("main:F");
    const pinnedFlow = pinnedById.get("main:F")!;
    expect(pinnedFlow.workflow_threads?.map((entry) => entry.id)).toEqual([
      "main:F",
      "wt1:S1",
      "wt2:S2",
    ]);
    expect(pinnedFlow.workflow_threads?.find((entry) => entry.id === "wt2:S2")?.needs_you).toBe(true);
    ```
    It fails on the PR code (the pills miss "wt2:S2") and passes with the fix. I checked both in a scratch copy. All 16 tests in the file passed with the fix.
  - Contract: the requirement "The projection marks workflow subtask leads, lists a workflow's pills and flags rolled-up running" now says "one pill per started subtask lead whose thread is not archived, pinned or not", and its scenario has the new pinned step. Its `Verified by` command is the same. Commit these spec edits with the fix.
  - Run the scenario's `Verified by` command and all of `apps/desktop/tests/unit/phone-projection.spec.ts`. Commit and push.

- [x] R1.2 Rule 3 (a check misses a failure the review bar covers: "for a subtask lead and its worker, idle and running"). Shown by a run: in a scratch copy I changed the `thread_allows` guard in `crates/pi-remote-core/src/app.rs` to `thread.task_lead.is_some() || (thread.workflow_thread.is_some() && thread.status != ThreadStatus::Running)`, and `workflow_subtask_shows_a_workflow_pill_and_is_read_only` still passed. Test-only fix. No product code changes.
  - In `crates/pi-remote-core/tests/task_threads.rs`, in `workflow_subtask_shows_a_workflow_pill_and_is_read_only`, right after the I1 block that ends with `shell.send(Event::Stop);` and `assert!(desktop.read(&shell).is_empty());`, and before `shell.send(Event::OpenThread { thread: "F".into() });`, add:
    ```rust
    let mut lead_running = change(2, 1);
    lead_running.threads = vec![ThreadSummary {
        status: ThreadStatus::Running,
        task_threads: vec![
            pill("S1", "Lead", ThreadStatus::Running, false),
            pill("I1", "Implementer", ThreadStatus::Running, false),
        ],
        ..sub("S1", "F")
    }];
    shell.deliver(&mut desktop, &Message::StateChange(lead_running));
    shell.send(Event::OpenThread {
        thread: "S1".into(),
    });
    desktop.read(&shell);
    assert_eq!(allows(&shell), [false; 4]);
    assert_eq!(shell.view().thread.unwrap().read_only.unwrap().target, "F");
    shell.send(Event::Steer {
        text: "Use X".into(),
    });
    shell.send(Event::Queue {
        text: "Then Y".into(),
    });
    shell.send(Event::Stop);
    assert!(desktop.read(&shell).is_empty());
    ```
    With the mutation it fails at `assert_eq!(allows(&shell), [false; 4])` (left `[false, true, true, true]`). On the PR code it passes. I checked both in a scratch copy.
  - Contract: the WHEN of "A subtask lead and its worker lead back to the workflow thread and cannot send" now adds "then a change makes S1 running, the user opens S1 and steers "Use X", queues "Then Y" and stops". Its THEN and `Verified by` command are the same. Commit this spec edit with the fix.
  - Run `node scripts/check-cargo-test.mjs pi-remote-core task_threads workflow_subtask_shows_a_workflow_pill_and_is_read_only`, then `cargo test -p pi-remote-core --test task_threads`, then `pnpm check:rust`. Commit and push.
