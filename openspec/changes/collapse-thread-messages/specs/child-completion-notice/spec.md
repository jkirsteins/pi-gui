## ADDED Requirements

### Requirement: The notice names the worker in the origin header

The notice SHALL start with the app-written origin header with the worker's project, the worker's `<workspaceId>:<sessionId>` id and the worker's title. The notice text that follows SHALL be the same as before.

Why: the parent's model and the timeline must see the notice as coming from the worker's side, not from the user, and the timeline draws it as a collapsed row.

#### Scenario: The notice starts with the worker's origin header

- **WHEN** a parent thread calls `create_child_thread`, the parent's turn ends, and the child's run ends with the plain reply "Header reply 6H" without calling `send_message_to_thread`
- **THEN** the model server receives a request for the parent session whose last user message starts with `[Message from project "<project>" in thread "<child workspaceId>:<child sessionId>" titled "<child title>"]`, a blank line and `[Worker run ended]`, and contains "Header reply 6H"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:child-completion-notice --grep "the notice starts with the worker's origin header"`
