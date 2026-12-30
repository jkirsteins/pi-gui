# Proposal

## Why

Saving UI state is the largest tagged cost in Electron main (lag probe tag `ui-state.write`, TASK-246): about 45 ms of main-thread time per save, 1,156 saves per hour, 52 s per hour. On the user's real data `ui-state.json` is 17.6 MB, and 15.3 MB of it is `orchestrationChildren` (270 child threads). Every save re-serializes all of it with pretty printing (about 40 ms). Then the atomic writer reads the old file back and parses it (about 32 ms, untagged) only to validate it.

TASK-276 explained why saves rose 4x after TASK-147: mostly 4x more work per hour. A smaller part is that the first open of a thread now waits about 0.5 s for a runtime process, so the two debounced saves per open no longer merge. TASK-281.1 fixes that part. This change makes each save cheap, whatever the reason for the call.

## What Changes

Each bullet names the scenario that checks it.

- Orchestration children move out of `ui-state.json` into their own store: one compact JSON file per child under `<userData>/orchestration-children/`. A save writes and serializes only the children whose saved form changed since the last save or load ("A save writes only the children that changed").
- On the first start after the update, each child found in `ui-state.json` and not yet in the child store is written to the store. Only then is `ui-state.json` written without the children. An exact copy of the old file is kept as `ui-state.pre-child-store.<id>.json`. When a child is in both places, the store wins. `ui-state.json` keeps version 19 ("Children in an older ui-state file move into the child store").
- One save scheduler: a save runs 250 ms after the last request, and at most 1 s after the first request of a burst ("A burst saves at least once per second and spaced requests save 250 ms after each", "Typing 50 characters saves UI state at most twice").
- Every save goes through one owner, `UiStatePersistence`. It writes `ui-state.json` and the child files only through `requestSave()`, `flushNow()` or the startup migration. Its writers are `#private`, and only it may import the raw ui-state and child-store writer modules, so no other module can write those files ("Only the UI state owner can write UI state").
- A save waits for child writes still in flight, and reports their failure. So quit writes every pending change ("A save waits for child writes still in flight", "Drafts, settings and child changes survive a quit right after the change").
- A test hook `holdScheduledUiStateSaves` stops scheduled saves from running, so a test can prove that the quit itself writes the pending changes. It sits in the existing `__PI_APP_TEST_HOOKS` object in `main.ts`, which is built only when `PI_APP_TEST_MODE` is `foreground` or `background` (commit `a5deb994` on `jk`, merged into this branch; that gate is `jk`'s behavior, checked by its own test in `apps/desktop/tests/core/app-lifecycle.spec.ts`), and calls the owner's `holdScheduledSavesForTest()` ("Drafts, settings and child changes survive a quit right after the change": its first THEN line fails when the hook does not hold the saves, and its later lines fail when the quit does not write).
- A child file that cannot be parsed, or that is missing while its `.bak` exists, is read from its `.bak`. A child file that parses but is not a valid child, or that has no usable backup, makes loading fail and is left unchanged, as for `ui-state.json` ("A damaged child file is recovered from its backup or left unchanged").
- After the first write of `ui-state.json` or of a child file in a process, later writes of that file do not read it again ("ui-state is compact and later writes do not read the saved file", "A save writes only the children that changed").
- `ui-state.json` and the child files are compact JSON, not pretty-printed ("ui-state is compact and later writes do not read the saved file", "A save writes only the children that changed").

Out of scope: caps or pruning of evidence, startup parse time (TASK-255), renderer work, and two problems found during design: the stale `queued` child status (follow-up TASK-281.6) and the `structuredClone` of all children on each orchestration projection (follow-up TASK-281.5).

## Capabilities

### New Capabilities

- `ui-state-persistence`: how the app saves and restores its UI state and its orchestration children: the save scheduler, the child store, the migration from older files, and the cost bound per save.

### Modified Capabilities

None.

## Acceptance criteria of TASK-279

| Backlog criterion                                                                           | Covered by                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Typing 50 characters causes at most 2 UI state writes                                    | "Typing 50 characters saves UI state at most twice"                                                                                                                                                        |
| 2. UI state written while running is restored after a restart, with drafts                  | "Drafts, settings and child changes survive a quit right after the change" and "Children in an older ui-state file move into the child store"                                                              |
| 3. No synchronous file I/O on the main thread                                               | File I/O was already async. Reworded as measurable work: "A save writes only the children that changed" and "ui-state is compact and later writes do not read the saved file"                              |
| 4. ui-state.write own time per hour at least 10x lower than jk in the scripted lag workload | Replaced by user decision (design D9), because it is not checkable as a command. Covered instead by "Typing 50 characters saves UI state at most twice" and "A save writes only the children that changed" |

## Impact

- `apps/desktop/electron/application/app-store.ts`: creates the owner and delegates to it; startup load and migration; the method behind the test hook.
- `apps/desktop/electron/main.ts`: the test hook `holdScheduledUiStateSaves`, gated on the resolved test mode by the merge of `origin/jk`.
- `apps/desktop/electron/orchestration/app-store-orchestration.ts`: its host interface gains `schedulePersistUiState()`.
- `apps/desktop/electron/persistence/app-store-persistence.ts`: child decoder export; the writer moves to `ui-state-file.ts`.
- `apps/desktop/electron/persistence/atomic-file-write.ts`: option to validate the existing file only once per process.
- New `apps/desktop/electron/persistence/ui-state-persistence.ts` (the owner) and `apps/desktop/electron/persistence/ui-state-file.ts` (the ui-state writer, moved from `app-store-persistence.ts`).
- `scripts/check-host-boundary.mjs`: only the owner may import the raw writer modules.
- New `apps/desktop/electron/persistence/orchestration-child-store.ts`.
- `scripts/state-owner-boundary.test.mjs`, `docs/architecture.md`, `apps/desktop/package.json`, and tests that read pretty-printed `ui-state.json`.
