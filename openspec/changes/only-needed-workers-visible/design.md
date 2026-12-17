# Design

## Context

See proposal.md for why. I read these facts from the code on 2026-12-17:

- The lifecycle plugin records role workers in `.pi-gui/bundled-plugins/lifecycle/workers.json` (`readWorkers`, `writeWorkers` in `plugins/lifecycle/src/workers.ts`). It maps a role to `{ sessionId, threadId, createdAt }`. Only the plugin writes it, in the `tool_result` hook of `create_child_thread` (`plugins/lifecycle/extensions/lifecycle.ts`). A helper (a `create_child_thread` prompt with no `Role:` header) gets `createDecision(...).kind === "helper"` and is not recorded.
- `createDecision` blocks a second brief for a recorded role, whatever the stage. A worker is freed only when `send_message_to_thread` to it fails with `Unknown thread` (`unreachableRole`). An archived thread is not listed by `listThreadsForContext`, so a send to it fails with `Unknown thread: <id>` (`resolveThreadTarget` in `apps/desktop/electron/orchestration/app-store-orchestration.ts`).
- A plugin reaches pi-gui only through `pi-gui:*` events on pi's extension event bus. The orchestration runtime extension (`orchestration-runtime.ts`) listens and forwards to main over the runtime bridge (`runtime-bridges.ts`, `main.ts`). Today a plugin can archive only its own thread (`pi-gui:archive-task`) and stand down a task at Done (`pi-gui:task-done`). There is no way for a plugin to archive a child.
- pi-gui already sends a parent a run-ended notice when a run the parent started ends without a report (`checkChildNotice`, `deliverChildNotice`). The child record field `noticeDue` is set while a notice is owed, and is persisted. `deliverChildNotice` clears `noticeDue` before it delivers. Delivery to an idle parent resolves only after the parent's run on it ends.
- An agent's archive of a child (`archive_child_threads`) uses `archiveIdleSession`, which writes the archive only when the driver confirms nothing is in flight and keeps the user's selection. `archiveFinishedLead` in `apps/desktop/electron/workspace/app-store-workspace.ts` archives a thread's open descendants first (`archiveDescendants`), then the thread (`archiveIdleSession`).
- The plugin's `set_stage` already emits `pi-gui:task-done` right after a successful move into done (`signalsTaskDone`). The same spot can act on a move into monitor.
- The Electron rig `apps/desktop/tests/helpers/stop-work-rig.ts` runs the real lifecycle plugin with a scripted model. `archive-finished-task.spec.ts` and `task-done-stand-down.spec.ts` use it with a fake `gh` on `PATH`, and role workers run on the scripted model there.

## Spikes

Spike 1, `/tmp/spike-437/bus.mjs`, 2026-12-17, with the repository's installed `@earendil-works/pi-coding-agent` (`dist/core/event-bus.js`). The bus is an in-process `EventEmitter`. A listener got the emitted object by reference, called a `reply` function from it after an `await`, and the emitter's promise resolved with `{"archived":true}`. So a plugin can get an answer from pi-gui through a `reply` function in the event data, with no second event.

Spike 2, code read of `ExtensionRunner.emitToolCall` in `dist/core/extensions/runner.js`: pi awaits each `tool_call` handler in turn and stops at the first `block`. So the plugin's `tool_call` hook can await pi-gui's answer before it lets `create_child_thread` run. The lifecycle plugin already awaits in this hook (`place ??= await locate(ctx)`).

Spike 3, code read: the runtime extension and the lifecycle plugin of one session share one bus (`pi.events`). The existing `pi-gui:archive-task` path depends on this and is covered by `archive-task-request.spec.ts`.

## Goals / Non-Goals

**Goals:**

- Helpers disappear from the sidebar as soon as their report is with their parent.
- Designer and reviewer disappear when the task enters Merge.
- Each review fix round runs in a fresh implementer, and at most one implementer is unarchived at any time.

**Non-Goals:**

- Child threads outside lifecycle tasks.
- Changing the agent tool `archive_child_threads` or its "only when the user asks" rule.
- Archiving the whole task at Done (task-archive).
- A fresh designer or reviewer per fix round.
- A brief format check for the fix round implementer.

## Decisions

### One new pi-gui request: archive a direct child

Event `pi-gui:archive-child`, data:

```ts
interface ArchiveChildRequest {
  sessionId: string;          // the sending thread's own session id
  childThreadId: string;      // child thread id or child session id
  when: "now" | "reported";
  reply?: (result: { archived: boolean; reason?: string }) => void;
}
```

- The runtime extension acts only on a request whose `sessionId` is its own thread's (the `ownContext` check `pi-gui:archive-task` uses). It calls a new bridge method `archiveChild(ctx, { childThreadId, when })` and passes the result to `reply`. Errors become `{ archived: false, reason: <message> }`.
- Main resolves the child with `ownDirectChild` (only the sender's direct children).
- `now`: archive when `busyChildReason` is undefined, `noticeDue` is unset and no notice delivery for the child is in flight. Else answer `archived: false` with the reason (for example "Child thread is running or has queued messages"). An already archived child answers `archived: true`.
- `reported`: set a new optional field `archiveWhenReported: true` on the child record (persisted with the rest of the record, so it holds across restarts). Then try the archive at once, and again after each child session event and after each notice delivery for that child. The try archives when the child is idle, `noticeDue` is unset, and no notice delivery for it is still on its way to the parent's transcript. A failed try leaves the mark for the next one.
- The archive itself archives the child's open descendants, then the child, with the agent paths (`archiveDescendants`, `archiveIdleSession`), so the user's selection stays and schedules are deleted.

Alternative: let the app decide from the brief text which children are helpers. Rejected: the app does not know lifecycle roles, and the plugin already decides helper versus worker.

Alternative: a plugin asks for any thread of its task. Rejected: the direct-child limit is the same rule `archive_child_threads` and `stop_child_thread` use, and every case here is a direct child of the thread that knows it.

### "Reported" means the notice is in the parent's transcript

`deliverChildNotice` to an idle parent resolves only when the parent's run on it ends. That can be minutes. So the archive does not wait for that promise. While a notice delivery for a marked child runs, main watches the parent's transcript for the notice item (the `custom` item whose `threadMessage.id` is the notice's id, as `launchPromptDelivery` does). Once it is there, or the delivery failed, the delivery counts as done for the archive try. A helper that reported with its own `send_message_to_thread` has no `noticeDue` after that send (existing code clears it), so it is archived when its run ends.

### Helpers are marked by the parent's plugin

In `tool_call`, the plugin remembers the tool call ids whose decision is `helper`. In `tool_result`, for such a call that returned a child (`createdChild(event.details)`) with no error in an active task, it emits `pi-gui:archive-child` with `when: "reported"`. Any thread of the task that starts a helper marks it this way. Outside a task worktree the plugin is not active, so nothing is marked.

### Merge archives the designer and the reviewer

In `setStage`, right before the `signalsTaskDone` block: when the assignment is the lead, the old stage is not monitor and the new stage is monitor, the plugin reads the worker record, emits `when: "reported"` for the designer and the reviewer (by `threadId`), removes both from the record and writes it, and adds the report line "pi-gui archives the designer and the reviewer once they are idle." The implementer and the babysitter stay. Removing the roles from the record frees them, so going back to design later lets the lead start a new designer without a failed send first.

### Fix round: the plugin archives the old implementer, then allows the new one

`createDecision` gets the task stage as a fifth parameter and a new result `{ kind: "replace"; role: "implementer"; old: Worker }`. It returns `replace` when the brief role is implementer, the stage is review and an implementer is recorded. If another call in the same turn already reserved the implementer role, it blocks with the existing "being created by another call" reason. This check comes before `replace`, so two parallel fix round briefs cannot both archive and create.

In the `tool_call` hook, for `replace`: reserve the role at once (before any await), then emit `pi-gui:archive-child` with `when: "now"` and a `reply`, and await the answer with a 10 second limit. A timeout counts as `archived: false` with the reason "pi-gui did not answer".

- Archived: remove the implementer from the record if it still holds `old.sessionId`, and allow the call. The existing `tool_result` code records the new implementer.
- Not archived: release the reservation and block with: "The implementer (session id <id>) is still working or could not be archived: <reason>. Wait for its report, then start the fix round implementer again. If it is stuck, stop it with stop_child_thread first."

This is how the change fits the rule "A second thread for a role is refused": the rule stays for every role and stage, except an implementer brief in review, which replaces instead of adding. Because the archive happens before the create, two implementers are never unarchived at once.

### When the old implementer is still running

The brief is refused, as above. The lead waits for the implementer's report (it wakes the lead), or stops a stuck implementer with `stop_child_thread` (which drops the notice owed and makes it idle), and sends the brief again. The plugin never stops a running implementer by itself, so no work is cut off.

### What the fix round brief holds

The lead writes it; `lead.md` lists the parts: the change folder (or the plan file in a Plan task), the `Review fix round <N>` section in `tasks.md` (or the plan file) to follow, the findings the designer accepted word for word, the pull request number and branch (the pull request exists and stays a draft), and the full output of any failed gate. The new implementer reads the git history itself. The plugin does not check the brief text.

### Who finishes the pull request

The archive commit (`openspec archive <name> -y`), the push and `gh pr ready` go to the current implementer, the one listed under Task state. That is the last fix round's implementer, or the build implementer when there was no fix round. A failed monitor gate also goes to the current implementer.

### Prompts

`plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/always.md` change as tasks.md section 6 says, with the exact lines.

## Review bar

The scenario checks prove:

- On the real Electron surface with the real lifecycle plugin and a scripted model: a helper is archived after its completed, failed or stopped notice is in the lead's transcript, without waiting for the lead's run; a briefed worker and a child outside a task are not archived; entering Merge archives the designer and the reviewer only and frees the designer role; a review fix round archives the idle implementer before the new one exists; a busy implementer is not replaced.
- In a unit test: the `pi-gui:archive-child` request is honoured only for the sending thread's own direct child.
- The lead and shared prompt texts.

They leave out, as accepted risks:

- A helper that reports with its own `send_message_to_thread` instead of its final reply. The helper prompt tells helpers to report in the final reply.
- A helper whose run was cut off by quitting the app (status interrupted), and the `archiveWhenReported` mark across a restart.
- A notice to a parent that is busy, which reaches the transcript later as a steer.
- A designer or reviewer still running when the task enters Merge (it is archived after its report, by the same `reported` path the helper scenarios check).
- The 10 second reply timeout, a timeout of the bridge, and a fix round brief from a thread that is not the old implementer's parent.
- The tests run in one window; how the sidebar draws the archived threads is not checked beyond the app state.

## Size

The change has 13 scenarios. 5 of them are the scenarios of "A second thread for a role is refused", copied because OpenSpec replaces a modified requirement whole. Only its first scenario's text changes ("in stage build"), and their tests stay as they are. The new behaviour has 8 scenarios. The requirement "The lead starts each worker once" (role-instructions) is removed and replaced by one new requirement with one scenario. The user chose one change for all three subtasks on 2026-12-17. The three parts share one new pi-gui request and one Electron test file, so splitting them would build the request in the first slice and only reuse it in the others. Keep one change.

## Risks / Trade-offs

- [The user restores an archived designer, reviewer or implementer after its role was freed] -> The lead may start a second thread for that role. Accepted: it needs a user action, and the user then sees both.
- [The old implementer is not a direct child of the thread that sends the fix round brief] -> The brief is refused with the reason. Accepted: the lead starts implementers.
- [pi-gui archives a helper that the user is reading] -> The selection stays on it, as with `archive_child_threads`. The history stays.
