## Why

In a task worktree, the lifecycle plugin refuses every `create_child_thread` call whose prompt does not start with a worker header (`Role: <role> | Effort: <effort> | Task: <name>`). Each worker role is also limited to one thread per task. So no thread in a task can start an extra thread for research or an independent second opinion. In practice, a lead wanted an independent review of its scope, was refused, and ran the `codex` CLI through bash instead.

The block was added by TASK-171 to stop a second lead. The same change added the real protection: a thread with the `pi-gui-parent-session` flag never becomes the lead. The user agrees that the create block is no longer needed for that.

Dropping the block alone is not safe. Today an unbriefed child is `blocked` and has no role. With no role, the edit guard lets it edit anything from build onwards.

Backlog: TASK-365.

## What Changes

- In a task, a `create_child_thread` call without a role header is allowed for every thread in the task, any number of times. The child is not recorded in the worker record and reserves no role.
- Briefed workers keep today's rules: a bad header, an effort above the default without `Reason:`, `Role: lead` and a second thread for a role are refused.
- A child started without a header in a task becomes a **helper**, not `blocked`. A helper never becomes the lead and keeps the model the app gave it.
- A helper gets a short helper prompt (`plugins/lifecycle/prompts/helper.md`): do what the parent asked, report back, change nothing in the task.
- A helper is read-only in the task worktree: its `edit` and `write` calls inside the worktree are refused, and paths outside it are allowed. It cannot start threads, change the stage, amend the contract, switch the task kind, or ask the user.
- The shared rules (`plugins/lifecycle/prompts/always.md`) tell threads to start a helper for research or a second opinion, and never to run other agent CLIs through bash.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-workers`: a child without a brief starts a helper instead of being refused. A helper cannot start threads.
- `role-models`: a child without a brief is a helper, not blocked. A helper stays a helper and cannot change the task.
- `edit-guard`: a helper edits nothing inside the worktree.
- `user-questions`: a helper does not ask the user.
- `role-instructions`: the helper prompt, and the shared rule about helper threads.

## Impact

- `plugins/lifecycle/src/assign.ts`, `src/workers.ts`, `src/guard.ts`, `src/ask.ts`, `extensions/lifecycle.ts`.
- New prompt `plugins/lifecycle/prompts/helper.md`. One edited prompt: `prompts/always.md`.
- Tests in `plugins/lifecycle/test/`: `lifecycle-workers.test.ts`, `lifecycle-role-recovery.test.ts`, `ask.test.ts`, `prompts.test.ts`, and a new `lifecycle-helpers.test.ts`.
- No desktop app change. pi-gui already passes the parent flag to every child thread and starts the child in the parent's worktree.
