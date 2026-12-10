## ADDED Requirements

### Requirement: Only a question cut off by its session closing stays marked open

The system SHALL mark a question as open for its thread in the catalog when its record is written, and SHALL remove the mark when the record gets its outcome, whichever way the question closes: an option, Confirm, Cancel, a close without an answer (Dismiss, a typed reply, Stop or archiving), the extension's abort, or a timeout. A question still open when its session closes SHALL keep its mark, so a graceful quit, a kill and a crash leave the same mark.

#### Scenario: Each close removes the mark and a session close keeps it

- **WHEN** after a first user message a thread asks a choice answered with an option, a confirmation answered with Confirm, a confirmation answered with Cancel, a choice closed without an answer, a choice the extension aborts, and a choice that times out, and then asks the choice "Left open" and its session is closed while it is open
- **THEN** while each question is open the catalog marks its request id as open for the thread, after it closes the mark is gone, and after the session is closed the catalog marks exactly the request id of "Left open"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node --test --test-name-pattern "only a question left open when its session closes stays marked" packages/pi-sdk-driver/test/question-records.test.mts'`

### Requirement: A question cut off by pi-gui stopping is asked again after launch

When pi-gui launches, the system SHALL send each thread one message about its marked questions that no user message follows. The message SHALL name each question, say that the user did not answer or close it and that nothing was approved, and tell the agent to call the tool that asked it again (`set_stage` for an approval). The system SHALL NOT answer any card itself, and SHALL send at most one message per mark.

#### Scenario: Killed with a choice open

- **WHEN** a thread's scripted model calls the project tool `pick_db`, which asks the choice "Which database?" with the options "Postgres" and "SQLite", and while the card is open the app's process group is killed with SIGKILL and the app is launched again with the same profile, with no user input
- **THEN** the scripted model receives exactly one request whose last message is a user message that contains "Which database?", "Postgres", "did not answer" and "set_stage"; the model calls `pick_db` again and the card "Which database?" is shown in the thread; and after the user clicks "Postgres" the next model request ends with the tool result "picked Postgres"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/reask-after-restart.spec.ts -g "a choice open when the app is killed is asked again after launch"`

#### Scenario: Quit with an approval open

- **WHEN** a thread's scripted model calls the project tool `approve_design`, which asks the confirmation "Approve design: Kept" and logs what the confirmation returned, the app quits normally while the card is open and is launched again, the model calls `approve_design` again on the message it gets, the user clicks Confirm on the new card, and then the app quits normally and is launched again and the user sends "say barrier" in the thread
- **THEN** after the first launch the scripted model receives exactly one request whose last message is a user message that contains "Approve design: Kept" and "Nothing was approved"; the tool's log holds exactly two entries, not approved for the first card and approved for the second; and when "say barrier" is answered, the model has received exactly one request for the thread since the second launch, and it holds "say barrier"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/reask-after-restart.spec.ts -g "an approval open when the app quits is asked again once and only a new card approves"`

#### Scenario: A question the thread moved past is not asked again

- **WHEN** a thread's transcript holds the user message "start", the question record q1, the user message "go on", the question record q2, and an assistant message, and the marks list q1, q2 and q3, where q3 has no record
- **THEN** only q2 is picked to be asked again, and with no marks nothing is picked
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/cut-off-questions.spec.ts -g "a cut-off question is asked again only when no user message follows it"`
