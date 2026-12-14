# Proposal

## Why

Today the turn gate gives a free slot to whichever waiting turn asked first. A task that spans several threads (lead, designer, implementer, reviewer) hands work from thread to thread, and at each hand-off its next turn queues behind turns of other tasks. So several tasks interleave, each one finishes late, and the user sees threads that look stalled. Under sustained high load there is also no floor: a task whose next step is its reviewer can wait without end.

## What Changes

- The gate orders waiting starts by task. A task is a top-level thread plus all its descendant child threads. The task that started first gets the next free slot. A slot that older tasks do not need still goes to a newer task; no slot is held in reserve.
- A task keeps its place while any of its threads runs (also with an open question), waits at the gate or has a queued message. It loses its place after its whole tree has been idle for 30 seconds. Its next start then counts as a new start.
- A new setting "Always allow at least" under "Machine load", a whole number from 1 to 50, default 1. While the load pause holds turns and fewer turns than this run, a held turn starts anyway, picked oldest task first. The turn limit still applies.
- **BREAKING (behaviour):** with the default floor of 1, a low-priority start is no longer held for high load when no turn runs. Four existing scenarios that relied on this now keep one turn running.
- Unchanged: the user's own messages always start, running turns are never interrupted, the load pause still holds only low-priority starts, viewed threads are still exempt, and "Resume anyway" still starts a thread at once.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `turn-slots`: waiting starts are granted oldest task first instead of in request order; tasks keep and lose their place by a fixed rule; the Settings page gains "Always allow at least", and old saved settings load with 1.
- `load-pause`: the floor lets a held start begin while fewer turns than the floor run; held starts resume oldest task first; the two existing scenarios keep a turn running.
- `scheduled-tasks`: the scenario for an archived paused run keeps a turn running, so the floor does not start the run.
- `sidebar-child-activity`: the scenario for a parent's high-load mark keeps a turn running, so the floor does not start the child.

## Impact

- `apps/desktop/electron/turn-gate/turn-gate.ts`: task order, task places, the floor.
- `apps/desktop/electron/application/app-store.ts` (`turnGateFacts`): three new facts (the top-level thread of a thread, threads with queued messages, the clock).
- `apps/desktop/contracts/desktop-state.ts`, `apps/desktop/electron/ipc/request-validation.ts`, `apps/desktop/electron/persistence/app-store-persistence.ts`: the new `loadFloor` setting.
- `apps/desktop/src/features/settings/settings-turns-section.tsx`, `apps/desktop/src/i18n/messages/en.ts`: the new row.
- Tests: `apps/desktop/tests/unit/turn-gate.spec.ts`, `apps/desktop/tests/core/turn-gate.spec.ts`.
- No lifecycle-plugin change. No new dependency.
