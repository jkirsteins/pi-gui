## Why

The rules that build the thread list, choose a row's status mark, route a card and order a workflow live in about 1,600 lines of TypeScript in `apps/desktop/contracts/`. The phone core has its own copy of some of them (the mark order, the hidden rows, the active count of a folded project, the finished stages). Two copies can drift apart. The user's rule is: "We need to make sure new features are added in the core btw we should never extend anything specifically in typescript." The guard does not cover these files today, so they can still grow.

This is backlog task TASK-473.25, slice B of the shared client core. The user chose the full scope: list rules, card routing and epic order.

## What Changes

- The rules of `thread-groups.ts`, `thread-recency.ts`, `task-threads.ts`, `workflow-cards.ts`, `workflow-order.ts` and `workflow-progress.ts` move into `crates/pi-client-core`. The desktop window and the main process call them through `contracts/client-core.ts`.
- Four helper rules move with them, because the core needs them or has a copy: the thread tree walks of `archive-family.ts`, the settings lookup of `lead-decisions.ts`, `blockingDependencies` of `workflows.ts` and `isFinishedStage` of `stage-title.ts`.
- The phone core drops its own mark order, hidden-row rule, active count and finished-stage rule, and calls the shared ones.
- The exported TypeScript names stay. They collect facts, call the core and build the rows from the app's own objects.
- The guard gets a `thread-list` area, and its count ratchet covers the moved files.
- Behaviour does not change on the desktop or on the phone.

Not in this change: thread actions through the core (TASK-473.26), rows shown before the host answers (TASK-473.16, TASK-473.19), the epic board's layout, the remote protocol, any visual change, and marks the phone does not have today (paused, slot, unseen).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `shared-client-core`: the core owns the thread-list, card and workflow-order rules on both surfaces, their cost on the window's hot path has a limit, and the guard covers the files they came from.

## Impact

- Rust: new modules in `crates/pi-client-core/src`, a new module in `crates/pi-client-wasm/src`, more cases in the shared suite, and `mirror.rs`, `header.rs` and `archive.rs` in `crates/pi-remote-core/src`.
- TypeScript: the six files above, `archive-family.ts`, `lead-decisions.ts`, `stage-title.ts`, `workflows.ts`, `client-core.ts` and a new `thread-list-facts.ts` in `apps/desktop/contracts/`. Files that import these names do not change.
- Guard: `scripts/check-client-core-owner.mjs`, its test and `scripts/client-core-ratchet.json`; `scripts/check-client-core-suite.mjs`.
- No change to the preload API, the remote protocol, saved data or styles.
