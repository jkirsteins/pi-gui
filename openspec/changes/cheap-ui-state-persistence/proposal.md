# Proposal

## Why

Saving UI state is the largest tagged cost in Electron main (lag probe tag `ui-state.write`, TASK-246): about 45 ms of main-thread time per save, 1,156 saves per hour, 52 s per hour. On the user's real data `ui-state.json` is 17.6 MB, and 15.3 MB of it is `orchestrationChildren` (270 child threads). Every save re-serializes all of it with pretty printing (about 40 ms). Then the atomic writer reads the old file back and parses it (about 32 ms, untagged) only to validate it. About 20 callers also skip the existing 250 ms debounce and save at once, `refreshState` included.

TASK-276 explained why saves rose 4x after TASK-147: mostly 4x more work per hour. A smaller part is that the first open of a thread now waits about 0.5 s for a runtime process, so the two debounced saves per open no longer merge. TASK-281.1 fixes that part. This change makes each save cheap, whatever the reason for the call.

## What Changes

- Orchestration children move out of `ui-state.json` into their own store: one file per child under `<userData>/orchestration-children/`. A save writes only the children whose saved form changed since the last save.
- On the first start after the update, children found in `ui-state.json` move into the child store. `ui-state.json` is then written without them. An exact copy of the old file is kept as `ui-state.pre-child-store.<id>.json`. No child data is lost and nothing is capped. `ui-state.json` keeps version 19. An older build can still read it; it just shows no children.
- One save scheduler for every caller: 250 ms after the last request, and at most 1 s after the first request of a burst. `refreshState`, the settings setters, attachments, run events and orchestration updates all use it. Only six places still save at once, each for a stated reason (design D4). Quit still flushes the pending save.
- After the first validated write of a file in a process, later writes of that file do not read and parse it again.
- `ui-state.json` and the child files are written as compact JSON, not pretty-printed.

Out of scope: caps or pruning of evidence, startup parse time (TASK-255), renderer work, and two problems found during design: the stale `queued` child status (follow-up TASK-281.6) and the `structuredClone` of all children on each orchestration projection (follow-up TASK-281.5).

## Capabilities

### New Capabilities

- `ui-state-persistence`: how the app saves and restores its UI state and its orchestration children: the save scheduler, the child store, the migration from older files, and the cost bound per save.

### Modified Capabilities

None.

## Acceptance criteria of TASK-279

| Backlog criterion | Covered by |
| --- | --- |
| 1. Typing 50 characters causes at most 2 UI state writes | Scenario "Typing 50 characters saves UI state at most twice" |
| 2. UI state written while running is restored after a restart, with drafts | Scenarios "Drafts, settings and child changes survive a quit right after the change" and "Children in an older ui-state.json move into the child store" |
| 3. No synchronous file I/O on the main thread | File I/O was already async. Reworded as measurable work: "A save writes only the children that changed" and "Later writes do not read the saved file again" |
| 4. ui-state.write own time per hour at least 10x lower than jk in the scripted lag workload Replaced by user decision (design D9): it is not checkable as a command. Covered instead by "Typing 50 characters saves UI state at most twice" and "A save writes only the children that changed". |

## Impact

- `apps/desktop/electron/application/app-store.ts`: save scheduler, callers, startup load and migration.
- `apps/desktop/electron/orchestration/app-store-orchestration.ts`: orchestration callers use the scheduler, except two notice-ordering saves.
- `apps/desktop/electron/persistence/app-store-persistence.ts`: compact JSON, child decoder export, migration copy.
- `apps/desktop/electron/persistence/atomic-file-write.ts`: option to validate the existing file only once per process.
- New `apps/desktop/electron/persistence/orchestration-child-store.ts`.
- `scripts/state-owner-boundary.test.mjs`, `docs/architecture.md`, `apps/desktop/package.json`, and tests that read pretty-printed `ui-state.json`.
