## 1. Start from the merged base

- [x] 1.1 Wait until PR #206 (TASK-360.48) is merged into `jk`. PR #203 (TASK-228.1) is merged already. Then run `git fetch origin && git merge origin/jk` in this worktree. Do not rebase. Resolve conflicts by keeping `jk`'s code; this change applies on top of it. If the "Phone list: threads appear late" change has landed and touches `projectThreads` or `workflowFields`, keep its code and apply task 3.2 on top.
- [x] 1.2 Run `pnpm install` so the unit tests can run.

## 2. The archive tool archives a workflow child with its tree

- [x] 2.1 In `apps/desktop/electron/workspace/archive-family.ts`, add `workflowTreeOf(state, target)` as in design Decision 1. It returns the leads of every workflow in `state.workflows` whose `workspaceId` and `sessionId` equal `target`'s, in node order, each lead as `{ workspaceId, sessionId }` followed by `descendantThreads(state.childThreadLinks ?? [], lead)`.
- [x] 2.2 In `archiveSession` in `apps/desktop/electron/workspace/app-store-workspace.ts`, replace the inline `leads` code with `workflowTreeOf(before, target)`: `children = [...descendantThreads(links, target), ...workflowTreeOf(before, target)].filter(isOpen)`. No other change.
- [x] 2.3 Write the two tests in `apps/desktop/tests/unit/archive-child-threads.spec.ts` first:
  - "an idle workflow child is archived with its leads and their workers": the fixture's host gets `workflows` with one workflow on `child` (nodes with leads `lead-1`, `lead-2`, `lead-3`), `childThreadLinks` with `designer-1` under `lead-1`, `lead-3` archived. `workflowTreeOf` in the host calls the real `workflowTreeOf` from `archive-family.ts`. `archiveIdleSession` goes through a real `createWorkspaceOwner` with a fake driver that records `archiveSessionIfIdle` calls, a `retireOwnedWorktree` spy and a `deleteScheduledTasksOfThreads` spy that records every ref it gets, as the test "a child that starts a turn before the write is refused" does. Assert the result, the write order `designer-1, lead-1, lead-2, child`, the retired worktrees, and that the deleted-schedule refs are exactly `designer-1`, `lead-1`, `lead-2` and `child`. It fails before 2.4 because only `child` is written.
  - "a workflow child with a busy thread in its tree is skipped whole": `designer-1` has title "Designer: Add a page" and status `running`. Assert the skip reason from the spec and no writes. It fails before 2.4 because `child` is archived.
  - Add `beginArchiving`, `endArchiving` and `workflowTreeOf` to the fixture host. The existing tests keep a host whose `workflowTreeOf` returns `[]`.
- [x] 2.4 In `apps/desktop/electron/orchestration/app-store-orchestration.ts`, add `workflowTreeOf`, `beginArchiving` and `endArchiving` to `OrchestrationOwnerHost`, add `busyTreeMemberReason`, and change `archiveIdleChild` as in design Decision 2. Wire the three members in `apps/desktop/electron/application/app-store.ts` where `createOrchestrationOwner` is called: `workflowTreeOf: (ref) => workflowTreeOf(this.state, ref)`, and `beginArchiving` / `endArchiving` on `this.archivingThreads` as the workspace owner's host does.
- [x] 2.5 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts apps/desktop/tests/unit/archive-family.spec.ts`, then the regression check for 2.2: `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "archiving the workflow thread removes each lead's worktree"` (with `PI_APP_TEST_LANE=core`). Commit this change's `openspec/` folder with this scenario, and push.

## 3. The phone projection marks threads of an archived workflow

- [x] 3.1 In `crates/pi-remote-protocol/src/envelope.rs`, add `workflow_archived` to `ThreadSummary` as in design Decision 3. Regenerate with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`. Add `workflow_archived: false` wherever a `ThreadSummary` literal lists every field (`cargo build` shows where).
- [x] 3.2 Write the test "a live lead of an archived workflow is a plain row marked workflow_archived" in `apps/desktop/tests/unit/phone-projection.spec.ts` first, with the state from the spec, using the existing helpers of that file. For the ranking part, call `snapshotMessages` with enough threads that the list budget splits them, as existing tests of that file do, and assert L1 comes before D1 and L2 in the order the phone gets them. It fails before the change because L1 has `workflow_thread`. Then change `workflowFields` in `apps/desktop/electron/remote/phone-projection.ts` as in Decision 3.
- [x] 3.3 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts`. Commit and push.

## 4. The core lists the lead and shows read-only without a button

- [x] 4.1 Write `lead_of_an_archived_workflow_is_listed_and_read_only_without_a_button` in `crates/pi-remote-core/tests/task_threads.rs` first, with the snapshot and steps from the spec, using that file's helpers (`online`, `row_ids`, `labels`). It fails before 4.2 because L1's composer allows send.
- [x] 4.2 In `crates/pi-remote-core/src/view.rs` and `app.rs`, make the changes of design Decision 4. Update every use of `ReadOnlyView` in the crate's tests to the new shape.
- [x] 4.3 Add the demo threads `demo-15` and `demo-16` of Decision 4 to `crates/pi-remote-core/src/demo.rs`, after `demo-14`.
- [x] 4.4 Run `cargo test -p pi-remote-core` and `cargo test -p pi-remote-protocol`. Commit and push.

## 5. iOS shows no button when there is none

- [x] 5.1 Write `testArchivedWorkflowLeadIsListedAndReadOnly` in `apps/ios/PiUITests/DemoTests+Pills.swift` first: launch the demo, swipe up at most 3 times until `thread-demo-15-title` is hittable, `openThread(app, id: "demo-15")`, then assert the notice text of `read-only-notice`, that `chat-with-lead` does not exist, that `composer-field` does not exist, that `pill-demo-15` has the label "Lead" and `pill-demo-16` the label "Designer", and that `app.buttons["Workflow"]` does not exist.
- [x] 5.2 In `apps/ios/Pi/Views/TaskPillRow.swift`, show the button in `ReadOnlyBox` only when `readOnly.button` is set, using its `label` and `target`. In `apps/ios/Pi/Views/ThreadScreen.swift`, build the `read-only` seam with the new shape (button label "Chat with Lead", target "demo-1").
- [x] 5.3 Run `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testArchivedWorkflowLeadIsListedAndReadOnly` on the reused simulator. Run no other iOS test. Commit and push.
