## ADDED Requirements

### Requirement: A message reaches a running thread before its run ends

For a running recipient, every `send_message_to_thread` message SHALL be delivered after the recipient's current tool calls finish and before its next model call, instead of after its run ends. The tool SHALL have no `urgent` option, and its texts SHALL not mention one.

Why: every message from another thread now steers, so a separate urgent option has nothing left to do.

#### Scenario: A message reaches a busy child before its run ends

- **WHEN** a parent sends a message, with no `urgent` option, to a child whose run is inside a long tool call and would make further model calls afterwards
- **THEN** the child's next model call already includes the message, before the child's run ends
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/stop-child-thread.spec.ts -g "a message reaches a running child before its run ends"`

#### Scenario: send_message_to_thread offers no urgent option

- **WHEN** the unit test reads the `send_message_to_thread` tool definition
- **THEN** its parameters have no `urgent` property, and its description, prompt snippet and prompt guidelines do not contain the word "urgent" in any case
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/tool-input-validation.spec.ts -g "send_message_to_thread offers no urgent option"`

## REMOVED Requirements

### Requirement: An urgent message reaches a running child before its run ends

**Reason**: Every thread message now steers a running recipient, so the `urgent` option is dropped (see "A message reaches a running thread before its run ends").

**Migration**: Call `send_message_to_thread` without `urgent`. A message to a running thread arrives after its current tool calls, as an urgent one did.
