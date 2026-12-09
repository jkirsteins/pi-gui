## ADDED Requirements

### Requirement: A workspace sync keeps each thread's status

The system SHALL NOT change the status of a thread that is already in the catalog when it syncs a project's threads from disk, at launch, on window focus or on request. Only the runtime process that holds a thread SHALL set its status, and main SHALL set it to idle when no runtime can be running the thread. A thread that the sync adds to the catalog SHALL start idle unless the process that syncs holds it.

#### Scenario: The window regains focus while a thread waits on a question

- **WHEN** a thread's turn runs a tool that waits on a choice shown as a card, the window regains focus, and a sync of the thread's project then finishes
- **THEN** the thread is still shown as running and the card still offers "or type a reply below"
- **AND** when the user then types a reply in the composer and sends it, the card closes, the reply shows in the thread at once and not as a queued message, no error is shown, and the model's next request holds the tool's result followed by the reply
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/question-card-reply.spec.ts -g "a thread waiting on a question stays running when the window regains focus"`
