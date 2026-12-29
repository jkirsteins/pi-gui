## MODIFIED Requirements

### Requirement: Quitting while threads run offers to pause them

A quit request while a thread is working SHALL show a prompt that names how many threads are working, with Pause and quit (the default), Quit now and Cancel. Pause and quit SHALL pause every tree with a working thread, show a wait notice with Quit now, and quit once those threads stop running. Quit now during the wait SHALL quit at once and leave them cut off. With no thread working, quit SHALL show no prompt.

#### Scenario: Pause and quit waits for the step, and the tree comes back paused with its queue

- **WHEN** thread A has a child C made by `create_child_thread`, the model replies of A and C each with one tool call are held, the app is asked to quit, and the test's quit prompt answers "Cancel"
- **THEN** the prompt's message is "2 threads are running", its detail is "Running threads will finish their current step and be paused. You can resume them after restart.", its buttons are "Pause and quit", "Quit now" and "Cancel" with "Pause and quit" the default, and the app, A and C are still running
- **AND** when the app is asked to quit again and the prompt answers "Pause and quit", the window shows "Waiting for 2 threads to finish their step..." and "Quit now"
- **AND** the user then sends "while waiting 4" with a pasted PNG image in A's composer, and the test runs `send_message_to_thread` from another thread B to C with "agent note 7", which returns the status `queued`
- **AND** after both replies are released, both tools run, the model gets no next request for A or C, and the app exits on its own with code 0
- **AND** after the app starts again with the same data, A and C show "Paused", the sidebar shows "1 paused thread", A's composer shows "while waiting 4" with its image as queued and its draft is empty, with C selected the view has no `queued-composer-message` row and the composer is empty, and the model gets no request for A or C within 3 seconds
- **AND** after the user clicks "Resume" in A's header, A's requests hold A's tool result, then "Resumed after a pause.", then "while waiting 4", each exactly once, and C's first request after Resume ends with C's tool result, "Resumed after a pause." and "agent note 7", in that order, each exactly once in C's requests, and C's transcript then has one `thread-message-row` whose preview reads "agent note 7"
- **AND** after A's and C's runs end, a quit request shows no prompt and the app exits within 5 seconds
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-pause.spec.ts -g "pause and quit waits for the step, and the tree comes back paused with its queue"`

#### Scenario: Quit now during the wait leaves the tree paused and cut off

- **WHEN** thread A has a child C made by `create_child_thread`, the model replies of A and C are held, the app is asked to quit, the prompt answers "Pause and quit", and the user clicks "Quit now" in the wait notice
- **THEN** the app exits with code 0 within 5 seconds of the click
- **AND** after the app starts again with the same data, A and C show "Paused", and A's transcript holds no notice for C within 5 seconds
- **AND** after the user clicks "Resume" in A's header, A's and C's next requests each hold "Paused: the current step was stopped before it finished." exactly once
- **AND** after C's continued run ends with the reply "C back 8T", A's transcript holds exactly one notice for C, and it contains "Status: completed" and "C back 8T"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-pause.spec.ts -g "quit now during the wait leaves the tree paused and cut off"`

## ADDED Requirements

### Requirement: A thread waiting on a card does not count as working

A thread SHALL count as working when it runs and has no open dialog. The quit prompt's count, the check whether a quit shows the prompt, and the threads Pause and quit pauses and waits for SHALL use only working threads.

#### Scenario: Only running threads without an open dialog are working

- **WHEN** the working threads are listed for a state with thread A running with no dialog, B running with an open confirmation, C running with an open text prompt, D idle with an open choice, and E idle with none
- **THEN** the list is exactly A
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/working-threads.spec.ts -g "only running threads without an open dialog are working"`

### Requirement: A card thread of a paused tree keeps its card and is not continued with a note

Pause and quit SHALL pause only the trees of the working threads. After a launch, a thread of a paused tree that shows a card again SHALL be left out of the threads Resume continues with a note. The tree SHALL stay paused. The answer to its card SHALL wait in its queue until Resume, like any message to a paused tree.

#### Scenario: Pause and quit pauses working trees only, and a card thread is not continued

- **WHEN** a pause owner over a fake host has top-level thread A running with its child C running, and top-level thread B running, and pause-all is asked for the threads A and C only
- **THEN** A's tree is pausing, B is not paused, and B was not asked to pause
- **AND** when, while A and C still run, a new owner loads the saved file (as after a quit), C is forgotten, and A's tree is resumed, the file saved after the forget lists A and not C, A's tree is still paused before the resume, and the host was asked to continue A with "Paused: the current step was stopped before it finished." and was not asked to continue C
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-pause.spec.ts -g "pause and quit pauses working trees only, and a card thread is not continued"`
