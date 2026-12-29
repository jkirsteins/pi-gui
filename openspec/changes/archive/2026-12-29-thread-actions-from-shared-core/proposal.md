## Why

The rules behind nine actions still live in TypeScript: archive, restore, mark read, pin, fork, rename, remove project, remove worktree and Stop. They are in the window's hooks, in `state-patches.ts` and in `contracts/archive-family.ts`. The phone core has its own copy of some of them: when a new name counts as a change, when Stop is possible, and the text of two questions. Two copies can drift apart. The user's rule is: "We need to make sure new features are added in the core btw we should never extend anything specifically in typescript."

TASK-473.16, TASK-473.19 and TASK-473.22 come next. They show the result of these actions at once on both surfaces. With the rules in one place, each of them changes the core once.

This is backlog task TASK-473.26, slice C of the shared client core. Slice B (TASK-473.25) moved the thread list.

## What Changes

- A new module `thread_actions` in `crates/pi-client-core` holds the rules:
  - which actions a thread's menu offers, and in what order;
  - when Stop and Fork are possible, and when a new name counts as a change;
  - the questions asked before an archive and before a project or worktree is removed;
  - which threads an archive takes along, and which thread shows next;
  - what an action shows before the desktop answers.
- The desktop window and the main process call it through `contracts/client-core.ts`. The exported TypeScript names stay, so existing tests stay as they are.
- The phone core calls it for the actions it has: archive, Stop, rename project, remove project and remove worktree. Its own copies go.
- The guard gets a `thread-actions` area, and the ratchet counts go down to the new numbers.
- Behaviour does not change on the desktop or on the phone.

Not in this change:

- Results shown earlier than today (TASK-473.16, TASK-473.19, TASK-473.22). Mark read, fork, remove project, remove worktree and Stop still show no result before the desktop answers.
- New actions on the phone. It gets no restore, mark read, pin, fork or thread rename.
- The general tracker that shows progress and errors for every window action.
- The remote protocol, texts and styles.
- The main process's own work: stopping runs, git, saving and refusals.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `shared-client-core`: the core owns the rules of the nine thread and project actions on both surfaces, their cost on each pushed state has a limit, and the guard covers the files they came from.

## Impact

- Rust: new `thread_actions.rs` in `crates/pi-client-core/src` and in `crates/pi-client-wasm/src`; new shared suite cases; `archive.rs`, `header.rs` and `app.rs` in `crates/pi-remote-core/src`.
- TypeScript under `apps/desktop`: `contracts/archive-family.ts`, `contracts/client-core.ts`, a new `contracts/thread-action-facts.ts`, `src/app/actions/state-patches.ts`, `src/features/threads/thread-actions.tsx`, `use-thread-actions.ts`, `use-workspace-menu.tsx`, `sidebar.tsx`, `use-tree-fork-modals.tsx`, `use-session-composer.tsx`, `composer-panel.tsx`, `App.tsx`, and one line in `electron/application/app-store.ts`.
- Guard: `scripts/check-client-core-owner.mjs`, its test, `scripts/client-core-ratchet.json` and `scripts/check-client-core-suite.mjs`.
- No change to the preload API, the remote protocol, saved data or styles.
