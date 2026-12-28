## Why

Small work has no light path today, on the desktop or the phone. A Worktree thread always runs the full lifecycle, and a Local thread refuses to change code. Spec and Plan add one more thing to understand. The user wants one rule for every project: a thread runs either the full lifecycle or as a normal thread.

## What Changes

- Every thread runs one of two processes. **Lifecycle** is the task lifecycle exactly as a Spec task runs today. **Freeform** is a normal thread: pi-gui adds no roles, stages, gates, guards or rules about code changes, commits or pull requests.
- A thread runs Lifecycle only in a linked worktree of a project with `openspec/config.yaml`, with the lifecycle built-in on, and when its worktree is not marked Freeform. Every other thread is Freeform. This includes every Local thread, and every thread while the lifecycle is off.
- The mark is an empty file `pi-gui-freeform` in the worktree's own git folder. All threads in that worktree, child threads included, share it. It survives a restart, and git deletes it with the worktree.
- New thread shows "Lifecycle" and "Freeform" only where both can run. Lifecycle is the default and nothing is remembered. The Spec and Plan buttons are gone.
- The phone shows the same choice. The desktop checks a phone start with the same rule. The phone protocol gets the kind value `freeform` and the project field `offers_process`. `offers_task_kind` and the kind `plan` go away. No protocol version change is needed.
- `start_thread` gets an optional `process` (`lifecycle` or `freeform`) and loses `kind`. Its text says to choose Freeform only when the user asked for it.
- The app shows the threads of a Freeform worktree, and of every worktree while the lifecycle is off, as normal threads: no task lead, no read-only box, no worker labels.
- The OpenSpec section that the lifecycle setup writes into `AGENTS.md` now holds only for Lifecycle tasks. Projects that already have the old text keep it.
- The "Primary checkout" instructions (`passive.md`) that forbid code changes in a Local thread are gone.
- **BREAKING** Plan is removed everywhere: the Spec and Plan choice, the `pi-gui-task-kind` flag, the `switch_task_kind` tool, the `task_kind` decision type, the plan gates, plan approval and plan amendment cards, the designer's plan file rights, and every Plan rule in the lifecycle prompts. Saved Plan data still loads: a saved `pi-gui-task-kind` flag is dropped, a saved `task_kind` decision value is dropped, and a task state with `kind: "plan"` reads as a normal task.

## Capabilities

### New Capabilities

- `thread-process`: the Lifecycle and Freeform processes, the Freeform mark, the New thread choice, how the app shows Freeform threads, the app-owned flags rule (moved here), dropping saved Plan flags, and loading a saved Plan task as a normal task.

### Modified Capabilities

- `start-thread-tool`: `process` replaces `kind`.
- `lead-decisions`: nine decision types, without `task_kind`.
- `desktop-remote-api`: `offers_process`, the Freeform start check, nine decision rows.
- `remote-protocol`: kind `spec` / `freeform` / `unknown`, `offers_process`.
- `remote-client-core`: the phone's New thread sends `freeform` when picked.
- `edit-guard`: the designer has no plan file rights.
- `contract-amendments`: no plan amendment.
- `review-gate`: monitor checks every task.
- `role-models`: a helper has no `switch_task_kind` to be refused.
- `task-stages`: leaving discuss is the same for every task.
- `role-instructions`: the prompts describe one kind of task.
- `lifecycle-setup`: the AGENTS.md section the setup writes binds only Lifecycle tasks.

### Removed Capabilities

- `task-kind`, `plan-gates` and `new-thread-task-kind` are retired.

## Impact

- Lifecycle plugin: `extensions/lifecycle.ts` (`locate`, prompt choice, flags, tools, gates, amend, Task state block), `src/state.ts`, `src/gates.ts`, `src/guard.ts`, `src/amend.ts`, `src/decisions.ts`, `src/progress.ts`, `src/setup.ts`, a new `src/freeform.ts`, prompts, and their tests.
- Desktop: `contracts/new-thread.ts`, `contracts/task-threads.ts`, `contracts/desktop-state.ts`, `contracts/lead-decisions.ts`, `contracts/extension-flags.ts`, `electron/application/app-store.ts`, `electron/application/app-store-utils.ts`, `electron/workspace/app-store-worktree.ts`, `electron/orchestration/*`, `electron/remote/phone-start.ts`, `electron/remote/phone-projection.ts`, `electron/ipc/request-validation.ts`, `electron/persistence/app-store-persistence.ts`, `electron/main.ts`, the New thread view and controller, `src/features/task-summary/task-summary-model.ts`, and tests.
- Rust: `crates/pi-remote-protocol` (envelope and generated TypeScript and Swift types), `crates/pi-remote-core` (view and `start_thread`).
- iOS: `apps/ios/Pi/Views/NewThreadSheet.swift`.
- Saved data: none is migrated. On this machine 1 done Plan task, 6 saved `pi-gui-task-kind` flags and 3 saved `task_kind` defaults exist; all load.
