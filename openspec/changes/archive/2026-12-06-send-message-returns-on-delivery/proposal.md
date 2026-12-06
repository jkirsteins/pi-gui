# Proposal

## Why

When an agent calls `send_message_to_thread` on an idle thread, the tool call only returns after the recipient's whole turn has finished. The sender looks busy and can't act while it waits, and the waits chain together. On 2026-12-06 in the "Sidebar indicator cleanup" task, the reviewer reported to the lead and stayed "running" in the sidebar. The lead then asked the implementer to merge the base branch and stayed frozen too. Both tool calls were still unfinished minutes later. That makes the task lifecycle look confused: a finished reviewer appears to run alongside the implementer. It also breaks the lead's rule never to wait inside its own turn.

## What Changes

- `send_message_to_thread` to an idle thread returns once the recipient has accepted the message and its turn has started. It no longer waits for that turn to end. This applies to threads in the same project and in other projects.
- If the recipient cannot start its turn (for example, no provider credentials), the tool returns an error result that names the failure, instead of reporting "Sent".
- A recipient that is already running behaves as before: the message is queued and the tool returns right away.

## Capabilities

### New Capabilities

- `thread-messages`: how one thread's agent delivers a message to another thread, and what the sender gets back.

### Modified Capabilities

(none)

## Impact

- `apps/desktop/electron/orchestration/app-store-orchestration.ts`: `send_message_to_thread` delivery, same-project and cross-project branches.
- It reuses the "run has started" acknowledgement that `create_child_thread` already uses.
- New Electron core test `apps/desktop/tests/core/thread-message-delivery.spec.ts`, plus a package script to run it. The scripted test model server gains a reply that never answers.
- No change to the sidebar, the lifecycle plugin, or the prompts.
