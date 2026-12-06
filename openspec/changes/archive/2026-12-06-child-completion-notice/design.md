## Context

See proposal.md - Why. What exists today:

- Child threads are `OrchestrationChildThread` records in `apps/desktop/electron/orchestration/app-store-orchestration.ts`, persisted in the UI state through `toPersistedOrchestrationChildren` and validated in `apps/desktop/electron/persistence/app-store-persistence.ts`.
- `projectSupervisionLoop` already flips a child's supervision gate to "wake" when the child goes from running to complete or failed. Nothing acts on it, and it fires for every run end, including scheduled runs and runs the user typed, so it cannot tell who started the run.
- The driver (`packages/pi-sdk-driver/src/session-supervisor.ts`) emits `runCompleted` or `runFailed` when pi settles a run. A run the user stops emits only `sessionUpdated` with an idle status. Pi handles queued follow-ups inside the same run, so a run "ends" only once the child's queue is empty.
- The driver reports how the newest reply ended as `lastRunOutcome`: `completed`, `stopped`, `failed` or `incomplete`, and nothing when the session has no assistant reply yet.
- `deliverBackgroundInstruction` (`apps/desktop/electron/conversation/app-store-composer.ts`) already does the delivery this change needs: it throws for an archived thread, starts a run on an idle thread, queues a follow-up on a running one through `replaceQueuedMessages` (which also starts it if pi settled in the meantime), and never touches the composer draft. Scheduled tasks and cross-project messages use it today.
- Desktop core tests can run real pi agent loops against `startScriptedOpenAiServer` (`apps/desktop/tests/helpers/scripted-openai-server.ts`), whose replies can be text or a real tool call such as `create_child_thread` or `send_message_to_thread`. `startHangingOpenAiServer` gives a model request that never answers.

## Goals / Non-Goals

**Goals:**

- The app, not the worker's memory, guarantees that a parent hears about every run it started.
- No extra lead runs for runs the parent did not start.

**Non-Goals:**

- Changing the role prompts. Workers keep reporting themselves; this change is the safety net.
- Notices for a child blocked on a dialog, and stalled-lead detection (TASK-85).
- Cross-project parents. A child always lives in its parent's project today.

## Decisions

### 1. A persisted "notice due" marker on the child record

Add an optional field to `OrchestrationChildThread`, for example `noticeDue: { requestedAt: string; runSeen: boolean }`.

- Set it (with `runSeen: false`) when `create_child_thread` delivers the brief, and when the parent's `send_message_to_thread` successfully reaches a thread that is the sender's own direct child. Setting it again while one is due keeps a single marker with the newer `requestedAt`.
- Clear it when that child's `send_message_to_thread` to its own parent succeeds.
- Clear it when the notice is sent.

A brief whose run fails before any reply makes `create_child_thread` itself return an error (`initialPromptDeliveryStatus`), so the parent already knows; no marker is set in that case.

It is persisted with the rest of the child record, so restarts know what is still owed.

Alternatives: acting on the existing "wake" gate was rejected because it fires for scheduled and user-started runs and records nothing about who started the run. A hook in the lifecycle plugin was rejected because it only exists in lifecycle sessions and cannot see a run that ends because the user stopped it or the app quit.

### 2. When to send

On each session event for a child session that has a marker:

- If the child is running, or has queued messages, set `runSeen: true` and wait.
- If the child is idle or failed with an empty queue and `runSeen` is true, the run has ended: send the notice.

`runSeen` keeps a `sessionUpdated` event that arrives between the parent's request and the start of the child's run from being read as "the run ended". Delivering the brief can return `responded` when the child's run already finished before the tool returned; that counts as a run seen.

At startup, after orchestration children are hydrated, every child with a marker whose session is not running is handled once: if its newest reply is newer than `requestedAt` and its outcome is `completed` or `failed`, that is the status (the run finished but the app quit before the notice went out); otherwise the status is `interrupted`. A child still running after startup is handled by the normal path.

### 3. Status

From the driver's `lastRunOutcome` at the moment the run ends: `completed`, `failed`, `stopped`, `incomplete`; no outcome counts as `incomplete`. `interrupted` is only produced by the startup check.

### 4. Delivery and at-most-once

Clear the marker and persist the UI state first, then call `deliverBackgroundInstruction` on the parent. If delivery throws (the parent is archived or gone), drop the notice and log it; do not retry. Clearing first means a crash between the two steps loses that one notice rather than sending it twice; the window is milliseconds, and TASK-85's stalled-lead check is the backstop. An archived parent is rejected by `deliverBackgroundInstruction` before anything is queued, so it is not brought back from the archive.

### 5. Notice text

One user message in the parent thread, for example:

```
[Worker run ended] "Implementer: Archived thread on startup" (thread c631ec58-...) ended a run you started without messaging you.
Status: completed
Its final reply:
<final reply text>
```

The thread id is the child thread id `list_threads` shows for that child, so the lead can pass it straight to `read_thread` or `send_message_to_thread`. The final reply is the text of the child's newest assistant message, cut to 4000 characters with a line pointing to `read_thread` when longer. Building the text is a pure function so the unit test can call it directly. The text never starts with `!`, which `deliverBackgroundInstruction` refuses.

## Risks / Trade-offs

- [The child finishes before the parent's own turn ends, so the "idle parent" test may actually exercise the busy-parent path] -> The core tests control ordering through the scripted server: hold the child's reply until the parent's turn has ended, or delay the parent's reply for the busy case. Helpers may grow a delayed-reply option.
- [A parent request queued while the child is mid-run, followed by the child reporting on the earlier work, clears the marker, so the follow-up's part of the same pi run gets no notice] -> Accepted. Pi treats it as one run, and the child did message its parent during it.
- [Restart tests are slow and close-time flaky on macOS (TASK-111)] -> Keep the two restart scenarios in their own tests so a flake points at them, and reuse the existing relaunch pattern from `thread-hierarchy-archive.spec.ts`.
- [A notice for a long-running parent adds one more queued follow-up the lead must read] -> Only parent-started runs produce one, and only when the worker did not report.

## Migration Plan

The new field is optional. Saved UI state without it loads as before, and the persistence validator accepts records with or without it. No rollback steps are needed beyond reverting the change.
