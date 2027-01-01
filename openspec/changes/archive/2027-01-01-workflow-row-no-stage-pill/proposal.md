# Proposal

## Why

The row of a thread that runs an epic shows two pills: "Workflow" and a stage such as "Discuss". The stage has no meaning there, because each subtask has its own stage. The phone and the desktop both show it. Epics whose task never got a name keep "Discuss" for as long as they run.

## What Changes

- The row of a workflow thread shows "Workflow" and no working stage, in the desktop sidebar and on the phone.
- This holds at once for epics that run now. No rename, no new run and no new phone build is needed.
- When the whole epic has ended, its row still shows Done, Merged or Closed next to "Workflow".

Not changing: subtask rows, threads that run no workflow, the "Workflow" pill, the progress line, the stored titles, the lifecycle plugin, the protocol and the iOS app.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `sidebar-stage-badge`: a workflow row shows a stage only when the thread has ended.
- `desktop-remote-api`: the phone gets no working stage for a workflow thread.

## Impact

- Shared core: a new `shown_stage` in `crates/pi-client-core/src/thread_marks.rs`, and its export in `crates/pi-client-wasm/src/thread_list.rs`.
- App code: `apps/desktop/contracts/client-core.ts`, `shownStage` in `apps/desktop/contracts/stage-title.ts`, and its two callers, `apps/desktop/src/features/threads/sidebar.tsx` and `apps/desktop/electron/remote/phone-projection.ts`.
- Ownership check: `scripts/check-client-core-owner.mjs` guards `shownStage`, and the count in `scripts/client-core-ratchet.json` goes down.
- Tests: `crates/pi-client-core/tests/thread_marks.rs`, `apps/desktop/tests/core/sidebar-stage-badge.spec.ts` and `apps/desktop/tests/unit/phone-projection.spec.ts`.
