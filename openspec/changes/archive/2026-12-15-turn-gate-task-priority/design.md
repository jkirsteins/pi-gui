# Design

## Context

`TurnGate` (`apps/desktop/electron/turn-gate/turn-gate.ts`) decides when an agent-started or schedule-started turn may begin. Its `walk()` sorts the waiting requests by `order` (request order) and grants each one while a slot is free. A request has a priority: `user` (always granted at once), `normal` (agent starts) or `low` (schedules, and reviewer or babysitter children). While the load is high, `walk()` holds every `low` request that is not `exempt` (its thread was viewed when it asked).

The gate reads facts through `TurnGateFacts`, which `turnGateFacts()` in `apps/desktop/electron/application/app-store.ts` builds. `walk()` runs on every request, release, settings change and load change, and on every `emit()` through `update()`.

Two problems follow from request order:

1. A task that spans several threads hands work from thread to thread. Each hand-off makes a new request, which queues behind requests of other tasks. So tasks interleave and each one finishes late.
2. Under sustained high load, a held `low` start never starts. A task whose next step is its reviewer stalls.

## Goals and non-goals

Goals: oldest started task first; a fixed rule for when a task loses its place; a load floor setting; the smallest change to the gate that does this.

Non-goals: holding `normal` starts under load (TASK-281.9 idea); preempting or pausing running turns; lifecycle-plugin changes; reading lifecycle stages; a setting for the idle grace time.

## Decisions

### 1. What a task is

A task is a top-level thread plus all its descendant child threads. The gate gets a new fact `taskOf(key): string`. It returns the session key of the thread's top-level ancestor, or the key itself when the thread has no parent. `turnGateFacts()` builds a child key -> parent key map from `state.orchestrationChildren` (`childWorkspaceId`/`childSessionId` -> `parentWorkspaceId`/`parentSessionId`) and walks it up. The walk stops when it sees a key twice, so a corrupt cycle cannot loop. The map is rebuilt only when the `state.orchestrationChildren` array changes identity (it is replaced, never mutated), so `taskOf` is cheap on every emit.

Epic workflow subtask leads are top-level threads: the workflow starts them with `startWorktreeThread` (`app-store.ts` line 972), not through `create_child_thread`. So each subtask of an epic is its own task, and the workflow thread is another task. Lifecycle workers (designer, implementer, reviewer) and their helpers are `create_child_thread` children, so they belong to their lead's task.

### 2. When a task starts, and its rank

The gate keeps `ranks: Map<taskKey, number>` and a counter. A task gets the next rank the first time the gate sees one of its threads running, or grants one of its starts. A user's send to an idle thread does not pass the gate, so the gate must also see running threads it was never asked about. So the task bookkeeping (Decision 4) runs at the start of every `walk()`, before the early return for "no requests and no reservations". It reads `runningKeys()`, which `used()` already reads. When several new tasks are first seen in the same walk, they get ranks in the order `runningKeys()` lists them. That order is arbitrary, but such ties need two tasks to start within one emit.

A task that waits at the gate but has never run or been granted has no rank. It has not started.

### 3. The grant order

`walk()` sorts the waiting requests by this key, and grants in that order:

1. Requests of ranked tasks first, by rank (oldest task first).
2. Then requests of tasks with no rank, by the smallest `order` among that task's waiting requests (the order their tasks first asked).
3. Within one task, by `order`.

Everything else in `walk()` stays as it is: the "later requests of a thread wait behind its first, except the user's own start" rule, the removal of a main request whose thread already runs, a `user` request always granted, and the cap check. A grant also ranks its task at once.

No slot is held in reserve: the walk grants any request that passes the checks, so a slot that older tasks do not need goes to the next request in the order.

### 4. When a task loses its place

A task is busy when any thread whose `taskOf` is the task:

- runs (`runningKeys()`, also with an open dialog, such as a lead blocked on an approval or merge card),
- has a waiting request or a reservation in the gate, or
- has a queued message (new fact `queuedKeys(): Iterable<string>`: the keys of `sessionState.queuedComposerMessagesBySession` with a non-empty list).

A task that is not busy is idle. The gate keeps `idleSince: Map<taskKey, number>` and reads the time from a new fact `now(): number` (`performance.now()` in the app, a fake clock in tests). In each walk, for each ranked task:

- If it is idle: set `idleSince` to now if unset. If now minus `idleSince` is at least `TASK_IDLE_GRACE_MS` (30,000), delete its rank and its `idleSince`.
- If it is busy: if `idleSince` is set and now minus `idleSince` is at least 30,000, delete its rank (the task was idle long enough while no walk ran; the bookkeeping that follows ranks it again as a new start when it runs or is granted). Then delete `idleSince`.

The check is lazy: it needs no timer. It is correct because a task's last busy-to-idle change always causes an emit, and so a walk, which records `idleSince`. The second rule covers a task that becomes busy again after a long idle time with no walk in between.

The app does not know lifecycle stages, so the rule does not use them.

Why a grace time: the hand-off from a finished child to its parent has a gap in which the whole tree looks idle (Spike 2). The gap lasts at least one disk write, and as long as a runtime process start when the parent's process is gone. 30 seconds covers that with a wide margin. The cost of a long grace is small: a task that really finished keeps its place for 30 more seconds, which matters only if it gets new work in that time.

### 5. How priority and task age combine

- `user` requests (the user's own messages, "Resume anyway") are granted at once, whatever the order, as today.
- `normal` and `low` requests share one order: oldest task first, then request order. Priority does not reorder them.
- The load pause still holds only `low` requests that are not `exempt`, subject to the floor (Decision 6). A held request is skipped and the walk goes on, so a newer task's `normal` start can pass an older task's held `low` start under high load. The load hold wins over task age; this is intended, because the load pause exists to keep the machine free.

Conflicts found:

- With normal load and a full limit, an older task's `low` start (its reviewer) now goes ahead of a newer task's `normal` start. Today the one that asked first wins. This is what "oldest task first" asks for, and it is what fixes the reviewer stall.
- With the default floor of 1, a `low` start is no longer held when no turn holds a slot. Four existing scenarios assumed it was held with nothing running (Decision 8).

### 6. The load floor

New setting `loadFloor` in `TurnSlotSettings`, shown as "Always allow at least" under "Machine load". In `walk()`, the load check becomes:

```ts
if (
  this.loadHigh &&
  !request.exempt &&
  request.priority === "low" &&
  used >= this.settings.loadFloor
) {
  reasons.set(request.key, "load");
  continue;
}
```

`used` is the same count as the cap uses (turns running with no open dialog, plus reservations), and it grows by one with each grant in the walk. So the floor starts held requests in the grant order (oldest task first) until `used` reaches the floor. A request that passes the load check still goes through the cap check, so the floor never starts a turn over the limit; it then waits with the reason "slot".

Validation: `loadFloor` must be a whole number from 1 to 50 (the cap's own range), whether the cap is on or off. Validation does not compare it with the cap. Rejected alternatives:

- Refuse a floor above the cap: then lowering "Turns at once" below the floor is refused too, and the user must lower two fields in the right order.
- Lower the floor when a save lowers the cap: a hidden rewrite of a saved value.

Since the cap check still applies, the floor works as at most the limit. The row's description says so.

### 7. Settings plumbing

- `apps/desktop/contracts/desktop-state.ts`: add `readonly loadFloor: number` to `TurnSlotSettings`, `loadFloor: 1` to `DEFAULT_TURN_SLOT_SETTINGS`, and to `validateTurnSlotSettings`, after the "Resume after" check: `if (!Number.isInteger(value.loadFloor) || value.loadFloor < 1 || value.loadFloor > 50) return "Always allow at least must be a whole number from 1 to 50";`.
- `apps/desktop/electron/ipc/request-validation.ts` (`expectTurnSlotSettings`): add `"loadFloor"` to the number keys.
- `apps/desktop/electron/persistence/app-store-persistence.ts`: add `"loadFloor"` to the `turnSlots` known keys in the structural check, and `write("loadFloor", typeof candidate.loadFloor === "number")` in `toTurnSlotSettings`. Old saved settings have no `loadFloor`, so the defaults spread gives 1. No version bump: the field is optional on disk.
- `apps/desktop/src/features/settings/settings-turns-section.tsx`: add `loadFloor` to `NumberField`, `NUMBER_FIELDS` and `draftsOf` (`String(settings.loadFloor)`), and a `SettingsRow` after "Resume after" in the "Machine load" group.
- `apps/desktop/src/i18n/messages/en.ts`: `settings.turns.loadFloor.title` = "Always allow at least", `settings.turns.loadFloor.description` = "While the machine is busy, paused turns still start until this many turns run. The turn limit still applies." Other locales fall back to English, as the other turn strings do today.

### 8. Existing scenarios that change

The default floor of 1 changes what happens when a `low` start asks while no turn holds a slot. These existing scenarios assumed nothing runs, so each now keeps one turn running. Their tests change the same way; their test names stay.

- `load-pause` "High load holds scheduled runs, reviewers and babysitters only" (unit): thread X runs.
- `load-pause` "A busy machine pauses a scheduled run and a reviewer, then resumes them" (e2e): A's reply stays held until after the load turns normal. Today A ends before the normal readings, which would leave no turn running and let the floor start the reviewer early.
- `scheduled-tasks` "A paused scheduled run whose thread is archived" (e2e): thread C's reply is held open.
- `sidebar-child-activity` "A parent shows its child's high-load pause on the real sidebar" (e2e): thread C's reply is held open.

The `turn-slots` requirement "The gate counts turns and keeps the thread's own state" said "in the order they asked"; its text now points at the new order. Its scenario is unchanged and still passes (Spike 1).

## Spikes

### Spike 1: the gate algorithm against old and new scenarios

A throwaway copy of `turn-gate.ts` in `/tmp/turn-gate-spike/gate.ts` with Decisions 2, 3, 4 and 6 added, and a script `/tmp/turn-gate-spike/run.ts` run with `node run.ts` (Node 26, type stripping). It ran:

- the existing scenarios "the gate counts running turns without an open question and grants held starts in order" (unchanged) and "high load holds scheduled runs, reviewers and babysitters only" (with X running): both pass;
- the existing load scenario without X: S is granted at once. This confirms that the default floor breaks the old scenario and that the change in Decision 8 is needed;
- the three new gate scenarios exactly as written in the delta specs: all pass.

Mutations, each run against the same script: grace 0 -> the place scenario fails at "idle 21 s keeps the place"; queued messages ignored -> fails at "queued message keeps the place"; grace never expires -> fails at "idle 31 s loses the place"; sort by request order -> the order and place scenarios fail; no floor -> the floor scenario fails. So each new scenario catches the defect it is meant to catch.

### Spike 2: does a hand-off leave the tree idle?

Traced in the code:

- `create_child_thread` and `send_message_to_thread` to an idle thread: the tool call runs inside the caller's turn and returns only after the target runs or its start waits at the gate (`launchPromptDelivery`). So the caller is running until the target's request exists. No gap.
- A message to a running thread or a workflow brief is queued (`alwaysQueue`), and a queued message counts as busy. No gap.
- A child's completion notice to its idle parent: the child's idle event calls `checkChildNotice`, which calls `sendChildNotice` without waiting (`app-store-orchestration.ts` line 1328). `deliverChildNotice` then clears `noticeDue` (line 1406) and awaits `persistUiState()` (line 1407), and `deliverBackgroundInstruction` (line 1424) awaits `ensureSessionReady` (`app-store-composer.ts` line 948) before `passTurnGate` (line 959). The child's idle status emits before all this, so a walk sees the whole tree idle. **A gap exists.** It lasts at least one disk write, and a runtime process start when the parent's process is gone.

The gap was found by reading the code, not measured at runtime. The design does not depend on its exact length, only on it being well under 30 seconds.

### Spike 3: are workflow subtask leads children of the workflow thread?

No. `startLeads` in `apps/desktop/electron/workflows/app-store-workflows.ts` calls `host.startLead`, which calls `workspaceOwner.startWorktreeThread` (`app-store.ts` line 972). No `orchestrationChildren` record links the lead to the workflow thread. So each subtask is its own task (Decision 1).

## Review bar

The scenario checks prove:

- the grant order by task, with descendants at any depth, unstarted tasks after started ones, and no slot held in reserve (unit test of `TurnGate` with fake facts);
- when a task keeps and loses its place: short idle gaps, a running thread with an open question, a queued message, and 30 idle seconds (unit test, fake clock);
- the floor: it starts the oldest task's held start, stops at the floor, and never passes the limit (unit test);
- the setting: default, range refusal and its message, persistence across a restart, and the Settings row (e2e on the real Electron surface), and old saved settings without the field (unit test of the decoder);
- that the existing load-pause, scheduled-task and sidebar behaviour still holds with the floor (existing e2e and unit tests, adjusted).

They leave out, as accepted risk:

- the real facts in `turnGateFacts()`: `taskOf` over real `orchestrationChildren`, `queuedKeys` over real queues, and `now`. No scenario runs a real multi-thread task through the gate. A wrong fact shows as request order again, not as a crash or a lost turn.
- the length of the real hand-off gap (Spike 2 is a code trace).
- the cost of the task bookkeeping on every emit (no performance check).
- the zh-CN text of the new row (it falls back to English).

## Risks

- A task that waits for the user in plain text (its lead's turn ended with a question in the transcript, no dialog) is idle and loses its place after 30 seconds. This follows the decided rule.
- Ranks for tasks first seen in the same walk follow `runningKeys()` order, which is arbitrary. This needs two tasks to start within one emit.
