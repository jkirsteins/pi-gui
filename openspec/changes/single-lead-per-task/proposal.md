# Proposal

## Why

A task must have exactly one lead: the thread the user started. Today the plugin makes any thread in a task worktree the lead when it has no saved role and its first message is not a brief. Nothing checks whether the task already has a lead. On 2026-12-06 the TASK-142 implementer got its brief while the lifecycle was not loaded. It was saved as lead when the plugin later saw a plain follow-up, and then showed in the sidebar as a second "[Build] TASK-142: Merge card" with lead instructions and `set_stage` (TASK-171). A commit on `jk` (1420973d) now reads the role from a thread's first message. That stops new cases of this path, but it does not repair threads already saved as lead. It also does not stop a child started without a brief, or a second thread the user opens in the worktree, from becoming a second lead.

## What Changes

- The plugin records the task's lead in `.pi/task/lead.json`: the session id of the first thread that becomes lead in the worktree. The record is never released or replaced: a task's lead is fixed for its whole life.
- A thread that would become lead, or that is restored as lead, while another session is the recorded lead is blocked instead. It has no role, does no task work, cannot change the stage, and is told which session leads the task.
- A thread saved as lead whose first saved message is a valid brief is corrected to that brief's role (model, effort and title as for a fresh brief). It does not claim the lead record.
- In a task worktree, a `create_child_thread` call whose prompt has no brief header is refused before the child exists, with a reason telling the caller to start the child with a brief. **BREAKING** for threads that started plain children inside an active task. Outside a task worktree nothing changes.
- Agents cannot edit `.pi/task/lead.json` with the edit or write tools, like `state.json` and `workers.json`.

## Capabilities

### New Capabilities

- `task-lead`: one lead per task for the task's whole life, the lead record, and refusing a second lead.

### Modified Capabilities

- `role-models`: a thread already saved as lead whose first message was a brief is corrected to the brief's role.
- `task-workers`: a child thread without a brief is refused in a task worktree instead of passing unchecked.
- `edit-guard`: the lead record is protected like the task state and worker record.

## Impact

- `plugins/lifecycle/extensions/lifecycle.ts`: role decision in the `input` handler, blocked-thread section in `before_agent_start`, `create_child_thread` check in `tool_call`.
- New `plugins/lifecycle/src/lead.ts` (lead record file); `plugins/lifecycle/src/workers.ts` (create decision); `plugins/lifecycle/src/guard.ts`.
- Tests in `plugins/lifecycle/test/`.
- No change to pi-gui's desktop or orchestration code.
