# Proposal

## Why

A task should have at most one thread per worker role (implementer, reviewer, PR Babysitter). Today nothing enforces this. The lead prompt says "start one implementer at a time", which allows a series of them. The babysitter prompt tells it to start its own implementer. The plugin does not know which workers exist. Duplicates clutter the sidebar with identical titles, throw away context an earlier worker built up, and can run in parallel in one worktree (TASK-90, seen on 2026-12-06 with three verifiers; the verifier role is gone since PR #12, the rule is not).

## What Changes

- The lifecycle plugin keeps a per-task record of worker threads (role -> thread) in `.pi/task/workers.json`, next to the task state. It is written when a `create_child_thread` call with a worker brief succeeds, from any thread of the task (lead or babysitter).
- A `create_child_thread` call whose prompt is a brief for a role the task already has is blocked. The result names the existing thread id and tells the caller to use `send_message_to_thread`.
- A `create_child_thread` call whose brief is unreadable, or raises effort without a `Reason:` line, is blocked before the child exists, with the same error the child would have shown.
- Parallel `create_child_thread` calls for one role in one turn create at most one thread.
- When `send_message_to_thread` to a recorded worker fails because the thread is unknown (archived or gone), the record for that role is cleared, so the lead can start a new one. Other delivery errors keep the record.
- The "Task state" section injected into every task thread's system prompt lists the recorded workers by role and thread id.
- Agents cannot edit `.pi/task/workers.json` with the edit or write tools, like `state.json`.
- `lead.md` says to start each worker role once and send every later piece of work (failed gate, added scenarios, review fixes) to the same thread with `send_message_to_thread`.
- `babysitter.md` no longer starts an implementer. A fix that changes behaviour goes to the lead, which sends it to the task's implementer.

## Capabilities

### New Capabilities

- `task-workers`: one thread per worker role per task, the record of worker threads, refusing duplicates, and replacing a worker that can no longer be reached.

### Modified Capabilities

- `role-instructions`: the lead starts each worker once and reuses it; the babysitter routes behaviour fixes through the lead instead of starting an implementer.
- `edit-guard`: the worker record is protected like the task state file.

## Impact

- `plugins/lifecycle/extensions/lifecycle.ts`: `tool_call` handling for `create_child_thread`, result handling for `create_child_thread` and `send_message_to_thread`, Task state section.
- New `plugins/lifecycle/src/workers.ts` (pure decisions and the record file), `plugins/lifecycle/src/guard.ts`.
- `plugins/lifecycle/prompts/lead.md`, `plugins/lifecycle/prompts/babysitter.md`.
- Tests in `plugins/lifecycle/test/`.
- No change to pi-gui's orchestration code; the plugin relies on the `create_child_thread` result details (`childThreadId`, `childSessionId`) and the `Unknown thread: <id>` error that `send_message_to_thread` already returns.
