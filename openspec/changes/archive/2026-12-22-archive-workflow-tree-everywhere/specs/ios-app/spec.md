## ADDED Requirements

### Requirement: The read-only box shows a button only when the core gives one

The thread screen's read-only box SHALL show the core's notice. It SHALL show the "Chat with ..." button only when `read_only.button` is set, with its label, and a tap SHALL open its target.

#### Scenario: A lead of an archived workflow opens from the list and is read-only

- **WHEN** the demo app shows the thread list and the user taps the row "Write the migration guide"
- **THEN** the thread opens, the read-only notice "Workflow subtasks are read-only. The Workflow Agent coordinates with them as necessary." is shown, there is no `chat-with-lead` button and no message field, and the pill row shows "Lead" and "Designer" with no "Workflow" pill
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testArchivedWorkflowLeadIsListedAndReadOnly`
