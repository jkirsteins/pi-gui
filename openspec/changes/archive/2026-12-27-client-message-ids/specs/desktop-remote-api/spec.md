## ADDED Requirements

### Requirement: The phone gets message ids in the transcript from version 16

The desktop SHALL send a user entry's message id as `message_id` to a phone on protocol version 16 or higher. An entry without an id SHALL have no `message_id`. An older phone SHALL get the same entries as before.

#### Scenario: Transcript entries carry the message id from version 16

- **WHEN** the test projects a transcript with a user message that has the message id X, a user message with no message id and an assistant message, for version 16 and for version 15
- **THEN** for version 16 the first entry has `message_id` X and the two others have no `message_id` key
- **AND** for version 15 no entry has a `message_id` key, and the entries are otherwise equal
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "transcript entries carry the message id from version 16"`
