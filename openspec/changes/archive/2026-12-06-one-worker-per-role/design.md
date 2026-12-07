# Design

## Context

- Worker threads are created by pi-gui's `create_child_thread` tool. pi-gui knows nothing about roles. The lifecycle plugin assigns a role only inside the child, from its first message (`nextAssignment` in `src/assign.ts`).
- The plugin already intercepts `tool_call` for `bash`, `edit` and `write`. pi runs `tool_call` and `tool_result` for every tool through the agent's `beforeToolCall`/`afterToolCall` hooks (`pi-coding-agent/dist/core/agent-session.js`), so tools registered by pi-gui are covered too.
- A successful `create_child_thread` result has `details.childThreadId` (a random UUID that only the parent's `list_threads` shows) and `details.childSessionId` (the child's session id). Checked in `apps/desktop/electron/orchestration/app-store-orchestration.ts` (`createChildThreadToolResult`).
- `send_message_to_thread` resolves its target through `listThreadsForContext`, which skips archived sessions, then through other projects. An unresolved target returns a result whose `details.error` and text are `Unknown thread: <id>` (`resolveOtherProjectThread`). A thread's session id resolves from any thread of the same workspace; a child thread id resolves only from its parent.
- In parallel tool mode, pi prepares each tool call (including `tool_call` handlers) in sequence, but execution of an earlier call can still be running when a later call is checked (`pi-agent-core/dist/agent-loop.js`, `executeToolCallsParallel`).

## Goals / Non-Goals

**Goals:**

- At most one implementer, reviewer and babysitter thread per task, enforced by the plugin, whichever thread of the task asks.
- The lead can see its workers after a restart or a compaction.
- A worker the user archived can be replaced without a special tool.

**Non-Goals:**

- Serialising the implementer and other threads in one worktree.
- Children created without a brief (they become leads by today's rule; tracked separately).
- Changing pi-gui's orchestration code.

## Decisions

1. **Record file `.pi/task/workers.json`, not a field in `state.json`.** `set_stage` reads `state.json`, waits on gates and the approval card, then rewrites the whole file. A worker recorded in the meantime (for example by a babysitter) would be lost. A separate file is written only by the worker code with a fresh read-modify-write. It is already outside git through the `.pi/task/` exclude line. Shape:
   `{ "implementer": { "sessionId": "...", "threadId": "...", "createdAt": "..." }, "reviewer": { ... } }`. Unknown keys and malformed entries are ignored on read; an unreadable file reads as no workers.
2. **Pure decisions in `src/workers.ts`.** Functions: read and write the record; `createDecision(record, pending, prompt, table)` returning allow (with the role to reserve), block (reason), or ignore (not a brief); `recordCreated`; `releaseUnreachable(record, threadId, errorText)`. The extension only wires hooks to them. Brief validation reuses `nextAssignment({ kind: "none" }, prompt, table)` so the parent refuses exactly what the child would block on.
3. **Reservation in memory, record on disk only on success.** On an allowed `tool_call`, the role is reserved in the thread's memory under the tool call id, before any `await`. A second call for that role sees the reservation and is blocked. On `tool_result` for that call id, a result with `childSessionId` is written to the file; any other result drops the reservation. `tool_execution_end` also drops a reservation still pending for its call id, because a call blocked by another extension or aborted skips `tool_result`. Keeping pending entries out of the file means a crash between check and result cannot leave a role locked forever. The cross-thread window (lead and babysitter creating the same role at the same moment) stays open; it needs two threads to act within one tool call's duration and the babysitter no longer creates workers at all.
4. **The session id is the id shown to agents.** Block reasons and the Task state section give the session id, because it resolves from the lead and the babysitter alike. Release matches either the session id or the child thread id, since the lead may use the id from its `create_child_thread` result.
5. **Replacement only on `Unknown thread`.** On `tool_result` for `send_message_to_thread`, when the input `thread_id` (trimmed) equals a recorded worker's session id or child thread id and the result's `details.error` starts with `Unknown thread`, that role is removed from the file. Other errors (delivery failures, a running session) keep the record, so a temporary failure never allows a second live worker. This ties the plugin to pi-gui's error text; both live in this repository and the test names the exact string.
6. **Lead briefs are refused in `create_child_thread`.** A task's lead is the thread the user started; a child briefed as lead would be a second lead that can call `set_stage`.
7. **Prompts.** `lead.md` Build: "Start the implementer once ..." plus a general rule covering reviewer and babysitter, the Task state list, and the replacement path. Review keeps "exactly one reviewer" and "the same reviewer thread". `babysitter.md`: behaviour fixes go to the lead with `send_message_to_thread`.
8. **Edit guard.** `editAllowed` refuses `.pi/task/workers.json` like `state.json`; the refusal reason says the file changes only through the plugin.

## Risks / Trade-offs

- [pi-gui changes the `Unknown thread` text] -> archived workers could no longer be replaced automatically. Mitigation: the test fixes the string, and the block reason tells the lead to ask the user if it cannot reach the worker.
- [Lead reuses a worker whose context is very long] -> accepted; context carried over is the point of the rule. The user can archive a worker to force a fresh one.
- [Cross-thread race] -> see decision 3; accepted.
