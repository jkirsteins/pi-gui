## Context

Backlog tasks TASK-437.4 (closed epic subtask leads are archived) and TASK-437.1 (helpers are archived once their report reaches the parent). The user confirmed the scope on 2026-12-26 and asked for the least possible scope.

Today:

- `archiveFinishedLeads` in `apps/desktop/electron/workflows/app-store-workflows.ts` archives a subtask lead only when the node is `merged` and the lead's task state is done with no outcome or `completed`. It calls `host.archiveLead`, which is `workspaceOwner.archiveFinishedLead`: `archiveDescendants` (every thread under the lead through `childThreadLinks`) and then `archiveIdleSession` for the lead. So archiving a lead already cascades to its workers and helpers.
- `tickOnce` runs `refreshResults` (which sends the "ended without a merge" notice and sets the node to `failed`) before `archiveFinishedLeads`. So the notice is sent before the archive.
- The board and `update_epic_plan` read only `node.status`. `changePlan` (`apps/desktop/contracts/workflows.ts`) accepts `satisfied` for any `failed` node. Nothing reads `leadArchived` except `archiveFinishedLeads`. `update_epic_plan` has no retry; it has `satisfied`, `drop` (waiting only), `add` and `edges`.
- `archive_child_threads` (`archiveChildThreadsToolResult` in `apps/desktop/electron/orchestration/app-store-orchestration.ts`) resolves ids with `ownDirectChild`: only direct orchestration children. `assertArchivableChild` refuses a child with an unarchived child. `archiveIdleChild` cascades only through `workflowArchiveOrderOf` (the leads of a workflow the child runs, with their descendants).
- A helper is a child whose `goal` (the `create_child_thread` prompt) has no `Role:` header: `parseBrief` (`plugins/lifecycle/src/roles.ts`) returns `undefined`.
- The run-ended notice is sent by `deliverChildNotice`. It calls `deliverBackgroundInstruction` with a `threadMessage` of kind `run-ended`, a fresh `id` and the child as sender. When the parent is busy the message waits in the parent's queue and is not in its transcript yet.
- The driver emits `transcriptItemAppended` with a `custom` item that carries `threadMessage` when such a message lands in the transcript. `AppStore` passes every session event to `orchestrationOwner.handleChildSessionEvent`.
- `stop_child_thread` drops the notice it would owe (`dropNotice: true`), so a helper stopped by its parent never sends a run-ended notice.

## Goals / Non-Goals

**Goals:** TASK-437.4 criteria #1 and #2; TASK-437.1 criteria #1, #2 and #4; the user's choices in discuss: helpers in every thread, and a wider `archive_child_threads`.

**Non-Goals:**

- Self-run tasks that end Closed (TASK-437.4 #3).
- Archiving role workers per phase (TASK-437.3) and designer and reviewer archive at Merge (TASK-437.2).
- TASK-437.1 #3 ("a child outside a lifecycle task is not archived"). The user chose "any thread".
- A new tool, a retry action, or keeping a closed lead's worktree.

## Decisions

### 1. The runner archives leads of every outcome

In `archiveFinishedLeads`, the node filter becomes `(node.status === "merged" || node.status === "failed") && node.lead && !node.leadArchived`, and the state check becomes `state?.stage === "done"` (the `outcome === "closed"` skip goes). A failed node whose lead never reached done (it could not start, or the brief failed) keeps its lead, because its state is not done. Nothing else in the runner changes. The status stays `failed`, so the board shows "Failed", the epic lead keeps the notice it got in `refreshResults`, and `satisfied` still works.

`plugins/lifecycle/prompts/workflow-lead.md` line "pi-gui archives this thread and its workers when the task ends merged or completed." becomes "pi-gui archives this thread and its workers when the task ends, whatever the outcome."

### 2. One tree walk for "the threads under a thread"

New pure function in `apps/desktop/contracts/archive-family.ts`:

```ts
/** Every thread under `target`, each after the threads under it; `target` itself is left out. */
export function archiveOrderUnder(
  state: WorkflowTreeState,
  target: WorkspaceSessionTarget,
): WorkspaceSessionTarget[];
```

- The children of a thread are, in this order: its `childThreadLinks` children, last started first (reverse link order, as `archiveDescendants` does), then the leads of the workflow whose `workspaceId`/`sessionId` is that thread, in node order.
- The walk is depth first, post-order: for each child, the threads under it, then the child. Each thread appears once, and a loop in the links does not hang (a `seen` set, as in `descendantThreads`).
- For a workflow thread F with lead L1 (designer D1) and lead L2 it gives D1, L1, L2. That is the order of the existing scenario, so `workflowArchiveOrderOf` is deleted and its callers use `archiveOrderUnder`. `workflowTreeOf` stays as it is (other callers use it).
- `OrchestrationOwnerHost.workflowArchiveOrderOf` is renamed `archiveOrderUnder(ref)`, wired in `app-store.ts` to `archiveOrderUnder(this.state, ref)`.

### 3. `archive_child_threads` reaches the whole tree

- New resolver `ownTreeMember(store, parentRef, threadId): SessionRef` replaces `ownDirectChild` for the archive tool only (`stop_child_thread` keeps `ownDirectChild`). It looks in `[...store.archiveOrderUnder(parentRef)]`, including archived threads, and matches the session id, the `workspaceId:sessionId` key, or the id of an orchestration child record whose session is in that list. Not found, or the caller itself: throw "Only threads under this thread can be archived."
- `archiveIdleTree(store, ref)` replaces `archiveIdleChild`. Steps:
  1. The target session must exist ("Child thread was not found.") and must not be archived ("Child thread is already archived.").
  2. `ensureSessionReady(ref)`, then repeat step 1.
  3. Target busy check: when the target is an orchestration child, `busyChildReason` (running, queued, not started). Otherwise: running, queued messages or a pending turn start gives "Child thread is running or has queued messages". The thrown text adds "; it was not archived.", as today.
  4. `members = archiveOrderUnder(ref)` filtered to sessions that exist and are not archived. For each member, `busyTreeMemberReason` with the new text `Thread "<title>" under it is running or has queued messages; nothing was archived.`
  5. `beginArchiving(ref)`; `archiveIdleSession` for each member in order, then for the target; `endArchiving(ref)` in `finally`.
- `assertArchivableChild`'s "own unarchived child threads" refusal is deleted: step 4 archives those children instead.
- After a successful archive, `updateChildSupervisionLoop(store, id, "stop", "Child thread archived.")` runs for the target and for every member that is an orchestration child.
- The result lists the id the caller passed, normalized as today: the child record id for an orchestration child, the `workspaceId:sessionId` key for any other thread.

Tool texts in `createArchiveChildThreadsTool`:

- description: "Archive idle threads under the current thread (its child threads, their children, and the subtask leads of the epic workflow it runs), with every thread under them, whatever their last run outcome, preserving their history and drafts. A target with a running or queued thread anywhere under it is skipped whole. Running, queued, not-started and unrelated threads are skipped. Archived threads can be restored from the sidebar."
- `thread_ids` description: "Exact ids of idle threads under this thread, as list_threads returns them."
- The label, snippet and guidelines stay. None of the texts may contain "completed" (existing scenario).

### 4. Helpers are archived when their notice lands

- `handleChildSessionEvent` gets one more branch, before the existing `noticeDue` check: when `event.type === "transcriptItemAppended"`, `event.item.kind === "custom"` and `event.item.threadMessage?.kind === "run-ended"`, it finds the orchestration child whose session is the message's sender (`senderWorkspaceId`, `senderSessionId`) and whose parent is `event.sessionRef`. When that child is a helper (`parseBrief(child.goal) === undefined`), it calls `void archiveHelper(store, child)`.
- `archiveHelper(store, child)` does nothing when the child has `noticeDue` (the parent already asked for more), when it is archived, or when it is running, queued or has a pending turn start. Otherwise it calls `archiveIdleTree(store, childSessionRef(child))`, then `updateChildSupervisionLoop(..., "stop", "Helper archived after its report.")`, `schedulePersistUiState()` and `emit()`. Any error is caught and logged with `console.warn`; nobody gets a message.
- Why the transcript event and not the end of `deliverChildNotice`: when the parent is running, delivery only queues the message. The event fires exactly when the message is in the transcript, for an idle parent and for a queued steer (spike 2). If the user deletes the queued message, the event never fires and the helper stays, which is safe. An app restart does not lose the trigger either, because the queued message is delivered after the restart and its event fires then.
- `stopChildThreadToolResult`: after the stop note and `updateChildSupervisionLoop`, when the child is a helper, it calls `archiveIdleTree`. On success the result text gets " It was archived." appended, and `details` gets `archived: true`. On failure the text is unchanged and the error is ignored.
- `createCreateChildThreadTool` gets the guideline "A child whose prompt has no Role: header is archived once its report reaches you. For more work, start a new child thread."

### 5. Existing tests that keep a helper open

Some tests start a child with no `Role:` header and then need it to stay open after its notice: a follow-up `send_message_to_thread`, a user message in the child, or `archive_child_threads` after `stop_child_thread`. Under this change such a child is archived. Those tests get a role header on the child prompt (for example `Role: implementer | Effort: low | Task: <name>\n`). Their scenario texts stay true, because they speak of a child, not a helper. Known files: `apps/desktop/tests/core/child-completion-notice.spec.ts`, `apps/desktop/tests/core/stop-child-thread.spec.ts`, `apps/desktop/tests/core/thread-stop.spec.ts`, `apps/desktop/tests/core/quiet-notifications.spec.ts`, `apps/desktop/tests/core/thread-pause.spec.ts`, `apps/desktop/tests/core/turn-gate.spec.ts`, `apps/desktop/tests/core/same-project-thread-messages.spec.ts`. The implementer runs each core spec that calls `create_child_thread` and fixes only those that break.

## Spikes

1. Archiving a lead cascades. `archiveFinishedLead` in `apps/desktop/electron/workspace/app-store-workspace.ts` calls `archiveDescendants(lead)` and then `archiveIdleSession(lead)`. The existing e2e "finished leads are archived with their workers, closed ones are not" checks the worker archive and that the leads' worktree folders are removed. Result: no new cascade code is needed for the runner.
2. The landing moment. A throwaway driver test (built `pi-sdk-driver`, scripted provider, copy of the fixture in `packages/pi-sdk-driver/test/custom-message-transcript.test.mts`, run outside the repo's tests and deleted) sent `sendUserMessage` with `threadMessage {id: "tm-1", kind: "run-ended", senderWorkspaceId, senderSessionId, project}` to an idle session. Result: one `transcriptItemAppended` event with a `custom` item whose `threadMessage.id` is "tm-1" and whose sender is set. Without `project` the item had no `threadMessage` (`readThreadMessageDetails` needs it); `deliverChildNotice` always sets `project`. A queued steer lands through `session.sendCustomMessage`, the same path that the existing driver test "custom messages sent during a run keep their persisted entry ids" checks for `transcriptItemAppended`.
3. A closed subtask stays actionable. Read-only check: the board view and `changePlan` use only `node.status`; `leadArchived` is read only by `archiveFinishedLeads`; `refreshResults` runs before `archiveFinishedLeads` in `tickOnce`. After the archive the lead's worktree is gone, so `readState` returns `undefined`, and `subtaskResult("failed", undefined)` returns `"failed"`. Result: the subtask stays failed and `satisfied` accepts it.
4. Recognising a helper. `workerRoleOfBrief` returns `undefined` also for a `Role: lead` brief and for a bad header. A helper must be "no header", so the code uses `parseBrief(goal) === undefined`, not `workerRoleOfBrief`.

## Risks / Trade-offs

- An archived closed lead loses its worktree and its local `pi/*` branch (the tracker removes it with `force`), as merged leads and the sidebar's Archive already do. Pushed work stays on the remote. The lead cannot be restored from the sidebar after its worktree is gone; its transcript stays readable. This is today's archive behaviour, now applied to closed leads too.
- In a thread outside a lifecycle task every child is a helper, so it is archived after its first report. A follow-up `send_message_to_thread` to it then fails as an archived thread. The new `create_child_thread` guideline tells agents to start a new child.
- `archive_child_threads` can now archive a subtask lead whose task is still going (only when the user asks). Its node then stays `running` and keeps a concurrency slot, as when the user archives a lead from the sidebar today.

## Review bar

The scenario checks prove:

- The runner in the real app archives done leads of all three outcomes with their workers, keeps the closed subtask "Failed" on the board, and sends the closed notice to the workflow thread. The retry of a failed or busy lead archive is checked through the real workspace owner over a fake store.
- The archive tool's logic over a fake host: target resolution by session id and by key, a lead of the caller's workflow and a worker under it, the refusal of a thread outside the tree, of a running target and of a target with a busy thread under it, the archive order, and the cascade to a restored grandchild. Its description text.
- The helper rule over a fake host: the archive after a run-ended item event from a helper, no archive before the event, none for a running helper, a role worker or a helper with a newer notice owed, the archive after `stop_child_thread`, and the `create_child_thread` guideline text.
- The workflow lead prompt text.

Not checked (accepted risk):

- The helper rule end to end in the real app. The event wiring (`AppStore` -> `handleChildSessionEvent`) exists already, and spike 2 showed the driver emits the event.
- The sidebar look after an automatic archive, and the selection when the archived helper is on screen (`archiveIdleSession` never changes the selection).
- Restart cases for the helper rule.
- `update_epic_plan` with `satisfied` for a closed subtask whose lead is archived. The archive leaves the status `failed` (checked on the board), and `changePlan` reads only the status (spike 3).
