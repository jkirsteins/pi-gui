## Why

The model and effort pickers show a default value as if the user had picked it. So nobody can tell which values pi-gui may change. A pick made in a running thread is also not recorded, so an approved epic plan can raise an effort that the user set by hand. This is backlog task TASK-423.9.

## What Changes

- The model picker and the effort picker each get a "Default" line at the top of the open list, on New thread and in a running thread.
- A picker on Default shows only `Default` on its button. In a running thread, the Default line also shows the real value the thread runs on.
- Any user pick in a running thread is recorded: the picker, `/model`, `/thinking`, the phone, and the command palette, which offers models only. Picking the value the thread already runs on counts too.
- Choosing Default in a running thread removes the record and sets the value pi-gui would use for that thread now.
- One rule decides whether the lifecycle plugin may set a lead's model or effort: is that picker on Default now? The lead start and the raise to `high` at an approved epic plan both use it.
- The record is saved per thread and survives a restart. A thread from before this change counts as Default, unless its start flags recorded a pick.

Not in this change: thread info in the sidebar, a Default line on the phone, a model or effort per role in Settings (TASK-181), the lead's worker-model switch card, and the values in the role table.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `model-picker`: the Default line, what choosing it does, which picks count, and what survives a restart. One scenario now expects `Default` on the button of a thread started without a pick.
- `role-models`: the lead start and the epic plan raise read the thread's picks as they are now, not its start flags.

## Impact

- Contracts: `extension-flags.ts`, `ipc.ts` in `apps/desktop/contracts`.
- Main: a new `electron/orchestration/thread-default.ts`; `app-store-composer.ts`, `app-store.ts`, `app-store-worktree.ts`, `workspace/extension-flags.ts`, `child-parent-flag.ts`, `orchestration-runtime.ts`, the IPC registration and the preload.
- Renderer: `model-selector.tsx`, `composer-panel.tsx`, `App.tsx`, `use-app-actions.ts`, `pending-values.ts`, `use-slash-menu.tsx`, `new-thread-view.tsx`, `use-new-thread-controller.tsx`.
- Plugin: `plugins/lifecycle/extensions/lifecycle.ts` and `plugins/lifecycle/src/decisions.ts`.
- Saved data: no new field and no migration.
