# Spec Delta

## ADDED Requirements

### Requirement: Archiving a thread closes its questions

The system SHALL close a thread's open questions unanswered when the user archives that thread, including threads archived along with it, so an archived thread never keeps a pending question.

#### Scenario: Archive with a question open

- **WHEN** a thread has an open choice and the user archives the thread
- **THEN** the thread is archived, no question is left open for it, and when the user unarchives it no question card is shown
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/question-cards.spec.ts -g "archiving a thread closes its open questions"`
