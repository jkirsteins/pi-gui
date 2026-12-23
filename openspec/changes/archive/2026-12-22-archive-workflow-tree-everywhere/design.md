## Context

- `archiveSession` in `apps/desktop/electron/workspace/app-store-workspace.ts` already archives a workflow thread's subtask leads and their descendants. Sidebar Archive, "Done and archive" and the merge card's archive (`archiveTask` in `apps/desktop/electron/main.ts`) use it. It stops runs, cancels cards, deletes schedules and retires owned worktrees (`archiveThreads`).
- Subtask leads are not child-thread links of the workflow thread. The runner starts them with `host.startLead` in `apps/desktop/electron/workflows/app-store-workflows.ts` and records them only in `workflow.nodes[].lead`.
- The agent tool `archive_child_threads` runs `archiveChildThreadsToolResult` -> `archiveIdleChild` in `apps/desktop/electron/orchestration/app-store-orchestration.ts`. `assertArchivableChild` looks only at orchestration child links, so it never sees the leads. `archiveIdleSession` then archives the one child. Its leads and their workers stay live.
- A child thread can be a workflow thread. `propose_epic_plan` and `AppStore.addWorkflow` have no rule against it.
- The other paths that archive with `archiveIdleSession` are `archiveIdleChild` and `archiveFinishedLead`. `archiveFinishedLead` archives a lead, not a workflow thread. The phone has no archive command (`apps/desktop/electron/remote/phone-commands.ts` only refuses archived threads). So the agent tool is the only gap.
- Phone: `buildThreadSidebarModel` puts only unarchived threads in `recencyOrder` (`apps/desktop/contracts/thread-groups.ts`), so an archived workflow thread is never sent to the phone. `nestThreads` drops a child's parent when the parent is archived, so the desktop sidebar shows such a lead as a top-level row.
- PR #206 (TASK-360.48, open) sets `workflow_thread` from `readOnlyEntryOf` (`apps/desktop/contracts/task-threads.ts`, PR #203, merged). It sets it whether or not the workflow thread is archived. The projection ranks rows with `task_lead` or `workflow_thread` last (`hidden` in `phone-projection.ts`). The core lists only rows with neither (`projects_view` in `crates/pi-remote-core/src/mirror.rs`). The core makes a row read-only when it has `task_lead` or `workflow_thread` (`thread_allows` in `app.rs`), and adds a Workflow pill from `workflow_thread` (`pills_view`).

## Goals / Non-Goals

Goals:

- The agent tool archives a workflow child with its whole tree, or archives nothing of it.
- On the phone, a live lead of an archived workflow is a top-level row. It and its workers stay read-only with the workflow notice. There is no Workflow pill and no "Chat with Workflow" button.
- A lead of a live workflow keeps today's phone behaviour.

Non-Goals:

- Unarchiving, the desktop sidebar, the desktop composer.
- Archiving leftover live leads automatically.
- Changing the existing rule that the tool skips a child with its own unarchived child threads.
- A lead whose start is still being delivered (`deliver` in `startLeads`) when the tool archives the workflow. `archiveSession` has the same gap today.

## Decisions

### 1. One function for "a workflow thread's tree"

Add to `apps/desktop/electron/workspace/archive-family.ts`:

```ts
/** A workflow thread's subtask leads, each followed by its descendants. Empty when `target` runs no workflow. */
export function workflowTreeOf(
  state: {
    readonly workflows?: readonly {
      readonly workspaceId: string;
      readonly sessionId: string;
      readonly nodes: readonly { readonly lead?: WorkspaceSessionTarget }[];
    }[];
    readonly childThreadLinks?: readonly ThreadLink[];
  },
  target: WorkspaceSessionTarget,
): WorkspaceSessionTarget[];
```

It is the expression `archiveSession` uses today, moved out: the leads of every workflow whose thread is `target`, each followed by `descendantThreads(links, lead)`. Each lead becomes `{ workspaceId, sessionId }` only. `archiveSession` calls it instead of its inline code. Behaviour of `archiveSession` does not change.

### 2. The agent tool archives the tree, idle or not at all

`OrchestrationOwnerHost` gets three members:

```ts
/** workflowTreeOf(state, ref) from archive-family.ts, over the current state. */
workflowTreeOf(sessionRef: SessionRef): readonly SessionRef[];
beginArchiving(sessionRef: SessionRef): void;
endArchiving(sessionRef: SessionRef): void;
```

`AppStore` wires them: `workflowTreeOf: (ref) => workflowTreeOf(this.state, ref)`, and `beginArchiving` / `endArchiving` as the workspace owner's host does today (`this.archivingThreads`).

`archiveIdleChild` keeps its checks and then:

1. `tree = store.workflowTreeOf(ref)` filtered to threads whose session exists and has no `archivedAt`.
2. For each member, in order, `busyTreeMemberReason(store, member)`: busy when `getQueuedComposerMessages(member).length > 0`, `turnStartPending(member)`, or the session status is `"running"`. The first busy member throws `Subtask thread "<title>" is running or has queued messages; nothing in the workflow was archived.` `<title>` is the member's session title. The "has not started its work" rule is not used for members. A lead whose brief failed would otherwise block the workflow's archive forever.
3. `store.beginArchiving(ref)`. Then `store.archiveIdleSession(member)` for each member in reverse order (workers before their lead), then `store.archiveIdleSession(ref)`. `store.endArchiving(ref)` runs in a `finally`.

`archiveIdleSession` already uses the driver's idle guard, retires the owned worktree, deletes schedules and unpins. Members are idle, so nothing needs stopping, and an idle thread has no open card.

The archiving mark matters. `startLeads` checks `host.isArchiving(workflowRef)` and archives a lead that it creates while the mark is set. So the runner cannot start a new lead in the middle of the tool's archive.

Accepted risk: a member that starts a turn after the check and before its write is refused by the driver. The members archived before it stay archived. The workflow thread stays live, so the parent can call the tool again. The skip reason is the driver's reason.

Alternative rejected: reuse `archiveSession` from the tool. It stops runs and moves the user's selection, and the tool must do neither.

### 3. Wire: `workflow_archived` on `ThreadSummary`

In `crates/pi-remote-protocol/src/envelope.rs`, after `workflow_thread`:

```rust
/// True when this thread is a subtask lead of an epic workflow, or a worker or helper of one,
/// and the workflow thread is not on the phone because it is archived. Never set with `workflow_thread`.
#[serde(default, skip_serializing_if = "is_false")]
pub workflow_archived: bool,
```

Regenerate the committed types with `PI_REMOTE_UPDATE_GENERATED=1 cargo test -p pi-remote-protocol --test generated`. The field is optional on the wire, so no protocol version bump is needed (`task_lead` and `workflow_thread` were added the same way).

The projection keeps the desktop's rule as the source of truth. In `workflowFields` in `apps/desktop/electron/remote/phone-projection.ts` (PR #206's version): when `readOnly?.kind === "workflow"`, set `workflow_thread: sessionKey(readOnly.thread)` if `entryByKey` has that key, and set `workflow_archived: true` otherwise. `entryByKey` holds only unarchived threads, so "not in `entryByKey`" means archived or gone.

With this, `hidden` in the projection and `projects_view` in the core need no change. A lead of an archived workflow has neither `task_lead` nor `workflow_thread`, so it ranks and lists like a normal row. Its workers have `task_lead`, so they stay hidden and are reached through the lead's pills. `pills_view` adds a Workflow pill only from `workflow_thread`, so none appears.

Alternative rejected: keep sending `workflow_thread` and let the core check whether that thread is in its list. Rows reach the phone in pieces (a snapshot, then changes), so a lead would flicker between hidden and shown, and the projection would still rank it as hidden. It also moves the rule away from the desktop.

### 4. Core: read-only without a button

In `crates/pi-remote-core/src/view.rs`:

```rust
pub struct ReadOnlyView {
    /// The notice to show.
    pub notice: String,
    /// The button under the notice, if its thread is on the phone.
    pub button: Option<ReadOnlyButton>,
}

pub struct ReadOnlyButton {
    /// "Chat with Workflow" or "Chat with Lead".
    pub label: String,
    /// The thread the button opens with `Event::OpenThread`.
    pub target: String,
}
```

`ReadOnlyButton` derives the same traits as `ReadOnlyView`.

In `crates/pi-remote-core/src/app.rs`:

- `thread_allows`: read-only when `task_lead.is_some() || workflow_thread.is_some() || workflow_archived`.
- `read_only`, in this order: `workflow_thread` set -> workflow notice, button "Chat with Workflow" to it. Else `workflow_archived` -> workflow notice, no button. Else `task_lead` set -> lead notice, button "Chat with Lead" to it. Else none.

The workflow notice for a worker of an archived workflow matches the desktop's notice, which `readOnlyEntryOf` decides.

`demo.rs` gets one archived-workflow task for the iOS test: lead `demo-15` "Write the migration guide" (`backlog_task` "TASK-50.1", `workflow_archived: true`, pills Lead `demo-15` and Designer `demo-16`) and worker `demo-16` "Designer: Write the migration guide" (`task_lead` "demo-15", `workflow_archived: true`). Both in project `demo-pi-gui`, status idle, `history(4)`.

### 5. iOS

`ReadOnlyBox` in `apps/ios/Pi/Views/TaskPillRow.swift` shows the button only when `readOnly.button` is set, with its `label` and `target`. The button keeps the identifier `chat-with-lead`. The `read-only` test seam in `ThreadScreen.swift` builds the new shape.

### 6. The desktop refuses phone messages to read-only threads

An older phone core ignores `workflow_archived`. It would show a lead of an archived workflow as writable. No main-process refusal exists yet (TASK-228.2 is To Do). So `handlePhoneCommand` in `apps/desktop/electron/remote/phone-commands.ts` refuses `send`, `steer` and `queue` when `readOnlyEntryOf(host.snapshot(), ref)` is set, with "This thread is read-only.". The check runs after the `answer` / `dismiss` block, so card answers and dismissals still work. Stop keeps its own rule. Version gating was rejected: the projection is one for all phones and does not know each phone's negotiated version.

The same file had a pre-existing bug: the stop refusal for a sub-thread called `result` instead of `commandResult`. It threw a `ReferenceError`, and the existing test "a phone stop for a sub-thread is refused" failed. The PR fixes that one word.

## Spikes and checked assumptions

All checked by reading the code on `jk` and PR #206's branch (`origin/pi/task-360-48-phone-5a6a1d`):

- A child thread can run a workflow: `createProposeEpicPlanTool` takes any caller, and `AppStore.addWorkflow` has no child rule. Result: true.
- Leads are not child links of the workflow thread: `startLeads` calls `host.startLead` and stores the lead only on the node. Result: true. So `assertArchivableChild` does not see them.
- The archived workflow thread is never on the phone: `recencyOrder` filters `archivedAt`. Result: true.
- The desktop sidebar shows a lead of an archived workflow as a top-level row: `nestThreads` skips a parent with `archivedAt`. Result: true.
- An optional wire field needs no version bump: `ThreadSummary` fields `task_lead`, `workflow_thread`, `rolled_up_running` use `serde(default, skip_serializing_if)`, and `tests/versions.rs` pins versions only. Result: true.
- `startLeads` archives a lead created while its workflow thread is marked archiving. Result: true (`app-store-workflows.ts`, after `host.startLead`).
- The worktree has no `node_modules`, so the existing unit test was not run in design. The implementer installs dependencies first.

## Coordination

- Build waits until PR #206 and PR #203 are merged into `jk`. PR #203 is merged; #206 is open. The first build task merges `jk` into this branch (no rebase).
- Another thread, "Phone list: threads appear late", also changes `projectThreads`. Its branch could not be found from this worktree. If it lands first, the merge of `jk` brings it in and `workflowFields` may conflict. Resolve by keeping its change and applying Decision 3 on top.

## Review bar

The checks prove:

- The tool's decision and order: which threads it archives, that it archives none when one is busy, and that each archived thread goes through the workspace owner's idle archive, which retires its worktree and deletes its scheduled tasks. The real `workflowTreeOf` is used.
- The projection's fields for leads and workers of archived and live workflows.
- The core's list, pills and read-only view for both cases.
- The iOS list shows the lead and its screen is read-only with no button.

They leave out (accepted risks):

- The `AppStore` wiring of the three new host members. Typecheck covers the shape only.
- The race in Decision 2 where a member starts a turn between the check and its write.
- A real git worktree removal by the tool. The unit test checks that `retireOwnedWorktree` is called. The existing core test "archiving the workflow thread removes each lead's worktree" covers real removal for `archiveSession`.
- iOS layout and visual details.
