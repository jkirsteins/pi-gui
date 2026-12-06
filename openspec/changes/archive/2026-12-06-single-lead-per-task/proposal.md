# Proposal

## Why

In pi-gui, each task row is a lead and the threads under it are workers. The lifecycle plugin cannot see that hierarchy. It makes any thread in a task worktree the lead when the thread has no saved role and its first message is not a brief. On 2026-12-06 the TASK-142 implementer got its brief while the lifecycle was not loaded. When the plugin later saw a plain follow-up, it saved the thread as lead, and the thread showed in the sidebar as a second "[Build] TASK-142: Merge card" with lead instructions and `set_stage` (TASK-171). Commit 1420973d on `jk` now reads the role from a thread's first message, which stops new cases of that path. A child started without a brief can still become a lead, and threads already saved as lead stay leads.

## What Changes

- pi-gui tells extensions which threads are children. While the lifecycle built-in is enabled, every session pi-gui lists as a child gets the extension flag `pi-gui-parent-session` set to its parent's session id. It is set when the child is created and whenever its session is opened again, so existing children get it too.
- The lifecycle plugin registers that flag and never makes a child a lead. A child takes its role from the brief in its first message, or is blocked when there is no valid brief. This also applies to a child already saved as lead, so the TASK-142 kind of thread is repaired. A thread without the flag (a task row) is assigned as before.
- In a task worktree, a `create_child_thread` call whose prompt has no brief header is refused before the child exists. The refusal tells the caller to start the child with a brief. **BREAKING** for threads that started plain children inside an active task. Outside a task worktree nothing changes.

## Capabilities

### New Capabilities

- `child-thread-identity`: pi-gui passes a child thread's parent session id to its extensions.

### Modified Capabilities

- `role-models`: a child thread is never a lead; it takes the role from its first brief or is blocked, also when saved as lead.
- `task-workers`: a child thread without a brief is refused in a task worktree instead of passing unchecked.

## Impact

- `apps/desktop/electron/application/app-store.ts` (`extensionFlagValuesForSession` for reopened sessions) and `apps/desktop/electron/orchestration/app-store-orchestration.ts` (child creation).
- `plugins/lifecycle/extensions/lifecycle.ts` (flag registration, role decision in the `input` handler) and `plugins/lifecycle/src/workers.ts` (create decision).
- Tests in `plugins/lifecycle/test/`, `apps/desktop/tests/unit/` and `apps/desktop/tests/core/`.
