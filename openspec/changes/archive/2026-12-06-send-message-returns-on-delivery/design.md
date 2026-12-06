# Design

## Context

`sendMessageToThreadToolResult` in `apps/desktop/electron/orchestration/app-store-orchestration.ts` delivers in one of two ways:

- Same project: `store.submitComposerToSession(target, message, [], { deliverAs: "followUp" })`.
- Other project: `store.deliverBackgroundInstruction(target, ...)`.

For an idle target, both end up calling `driver.sendUserMessage` -> `SessionSupervisor.sendCheckedMessage` -> `await session.prompt(...)` (`packages/pi-sdk-driver/src/session-supervisor.ts`). That promise only resolves when pi's turn ends. So the tool call takes as long as the recipient's whole turn.

Evidence that this is the live behavior: in the session files of the "Sidebar indicator cleanup" task (worktree `why-are-some-sideb-0e2d07`), the reviewer's last entry is a `send_message_to_thread` call from 18:13:06. The lead received it at 18:13:07, but the call still had no result at 18:17. The lead's own `send_message_to_thread` to the implementer, called at 18:13:17, was also unfinished while the implementer worked.

Two more facts from the code:

- `submitComposerToSession` catches send errors and returns `withSessionError(...)` without rethrowing. So today a recipient that fails to start is still reported as "Sent".
- `create_child_thread` already solves the same problem for a child's first prompt. `launchInitialChildPrompt` starts the submission without waiting for it to finish, then watches session events. It returns `running` once the session runs and a 1 s grace period (`CHILD_RUNNING_FAILURE_GRACE_MS`) has passed, `responded` if a reply arrived, or an error if `runFailed`, a session error, or a failed session shows up. There is also a `CHILD_START_TIMEOUT_MS` timeout. The test "create_child_thread returns after a slow worker starts, before its turn completes" proves this against a model server that never answers.

## Goals / Non-Goals

**Goals:**

- `send_message_to_thread` returns once the recipient's turn has started, for both delivery paths.
- A recipient that fails to start is reported as an error.

**Non-Goals:**

- The renderer's "send follow-up to child" action (`sendChildThreadFollowUp`). The user triggers it and it does not block an agent.
- Changing what the recipient receives, the cross-project header, or the queued path for a running recipient.
- Telling the sender when the recipient finishes. That is TASK-22.

## Decisions

1. **Reuse the start acknowledgement from `create_child_thread`.** Generalize `launchInitialChildPrompt` into a helper that takes a function which starts the delivery. It resolves on "run started plus grace" or "responded", and rejects on start failure or timeout. `send_message_to_thread` uses it for an idle target on both paths. Alternative considered: send without waiting at all and return immediately. Rejected because start failures, such as missing auth, would then be silent.
2. **Decide idle vs running by the recipient's session status before sending, as today.** A running recipient keeps the existing queued path, which already returns at once (it only calls `replaceQueuedMessages`).
3. **The background submission's own promise must never cause an unhandled rejection.** It is observed only through the helper, as in `launchInitialChildPrompt`.
4. **Result shape is unchanged** (`status: "sent" | "queued"`, `queuedMessageCount`, `project`). A start failure goes through the existing `sendMessageToThreadErrorResult` with the failure text.

## Risks / Trade-offs

- [The recipient's turn fails after the grace period] -> The sender is told "sent". This is the same as `create_child_thread`, and the failure shows in the recipient's thread. Reporting results back to the sender is TASK-22.
- [Same-project failure path puts the text back into the recipient's composer draft (existing `submitComposerToSession` behavior)] -> Unchanged by this change. Noted for a follow-up if it matters.
