## Why

`start_thread` sometimes tells the calling agent "The thread ... started, but its prompt was not delivered: The thread prompt submission completed without starting a run or producing a response." In those cases the prompt was delivered, and the run started and finished. The agent then retries or gives up. The lifecycle gates that run `apps/desktop/tests/core/start-thread-tool.spec.ts` fail at random.

This is a product bug, not a test race. The runtime's reply to the send can reach the app before the app has applied the run's events. The delivery check then reads a transcript that does not show the prompt yet. design.md has the reproduction and the evidence.

## What Changes

- The prompt delivery check (`launchPromptDelivery` in `apps/desktop/electron/orchestration/app-store-orchestration.ts`) no longer fails at once when the send returns while the app still shows the thread as running. It waits for the run's events, which are still on their way. Then it decides as before: responded, running, or a failure.
- A thread that the app does not show as running when the send returns is still reported as "not delivered" at once, as today.
- A run that fails after the send returned is reported with the run's own error, not the generic "completed without starting a run" message.
- A new deterministic unit test forces the late events. No retries are added to any test.
- One poll in the start-thread e2e file that covers a whole thread start gets the same 60 s bound as the same step elsewhere in the file. The default 5 s was too tight under load.
- Investigated and not fixed here: Electron's slow exit after `will-quit` under extreme load. A bare Electron app shows the same slowness, so it is outside pi-gui (design.md, "Scope round 2"). It is filed as TASK-466.

Not changing:
- The phone-start work from PR #221 (subscribing before the first send, transcript reload on first listen, pending-dialog replay).
- `send_message_to_thread` to a running or paused recipient. That path queues the message and does not use this check.
- The driver and the runtime process. The event channel and the reply keep their current order.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `start-thread-tool`: adds how the tool reports a started thread whose run's events reach the app late, and that real failures are still reported.

## Impact

- `apps/desktop/electron/orchestration/app-store-orchestration.ts`: `launchPromptDelivery` only. `create_child_thread` and `send_message_to_thread` to an idle recipient share this function, so they get the same fix.
- New test file `apps/desktop/tests/unit/start-thread-delivery.spec.ts`.
- `apps/desktop/tests/core/start-thread-tool.spec.ts`: one poll timeout.
