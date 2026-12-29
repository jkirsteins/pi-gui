## ADDED Requirements

### Requirement: A lead cut off by pi-gui stopping continues after launch

When pi-gui launches, the system SHALL send one thread message from pi-gui to each thread that the catalog lists as running and that is the lead of a task. The message SHALL say that the app stopped during the thread's turn and that a running tool call has no result, and SHALL tell the agent to check the state of the work and continue. A lead with a cut-off question to ask again SHALL get only the message about that question. Any other thread SHALL get no message for its cut-off turn.

#### Scenario: Killed while a lead and a Freeform thread are working

- **WHEN** a project with OpenSpec has a Lifecycle worktree thread and a Local thread, the scripted model's request for each never ends, the catalog lists both as running, and the app's process group is killed with SIGKILL and the app is launched again with the same profile, with no user input
- **THEN** the scripted model receives exactly one request, for the lead, whose last message is a user message that contains "The app stopped while this thread was working" and "set_stage", and the lead's transcript has one `thread-message-row` element whose `message-project-origin` element reads "From the app" and shows the model's reply
- **AND** the Local thread's transcript has no `thread-message-row` element, and after the user sends "say barrier" in it and gets the reply, the model has received exactly one request for the Local thread since the launch, and it holds "say barrier"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/cut-off-lead.spec.ts -g "a lifecycle lead cut off by a kill of the app continues after launch, and a Freeform thread does not"`

#### Scenario: Quit while a lead and a Freeform thread are working

- **WHEN** the same two threads are working as in the scenario above, and the app quits normally and is launched again with the same profile, with no user input
- **THEN** the model's requests and both transcripts are as in the scenario above
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/cut-off-lead.spec.ts -g "a lifecycle lead cut off by a quit of the app continues after launch, and a Freeform thread does not"`

#### Scenario: A question to ask again comes first

- **WHEN** the message for a thread after a launch is chosen for: a lead that was running and has no cut-off question; a lead that was running and has one cut-off question; a thread that was not a running lead and has one cut-off question; and a thread that was not a running lead and has none
- **THEN** the first gets the cut-off turn message, the second and third get the message about the question, and the fourth gets no message
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/cut-off-questions.spec.ts -g "a cut-off lead is told to continue, and a question to ask again comes first"`
