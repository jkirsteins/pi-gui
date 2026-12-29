# thread-pause Specification

## Purpose

Pause a top-level thread and everything it started at the end of their current steps, keep them resumable across an app restart, and resume them on the user's word. This lets the user quit the app without losing work.

## Requirements

### Requirement: A pause ends a run at the end of its current step

A step SHALL be one model reply plus the tool calls it made. When a pause is requested for a running thread, the thread SHALL finish and save its current step, also a reply or tool calls in flight. Its run SHALL then end without the next provider request. A continue an extension asks for at the run's end SHALL make one step that ends the same way. Messages queued meanwhile SHALL stay queued. A run whose step ends with tool results SHALL be reported as ended by the pause.

#### Scenario: A pause waits for the step and makes no next request

- **WHEN** a driver session's model reply with one tool call is held, a pause is requested, a message is queued, and the reply is released; and in a second session a pause is requested while a batch of two tool calls runs, and the tools then finish
- **THEN** each session's run ends after its step, and the model got exactly one request per session
- **AND** each session file holds the user message, the assistant message and one result per tool call, and no message is aborted
- **AND** the first session's queued message is still in its queue, and each run is reported as ended by the pause
- **AND** in a third session whose held reply is a final text reply, a pause ends the run with that reply and the run is not reported as ended by the pause
- **AND** in a fourth session with an extension that asks once at `agent_before_settle` to continue, a pause during a reply with one tool call gives exactly two model requests, the second reply's tool runs, and the run is reported as ended by the pause
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/thread-pause.test.mts "a pause waits for the step and makes no next request"'`

### Requirement: Resume continues a run from its saved session

Resuming a thread whose run a pause ended SHALL start a run from its saved session with a note that is saved and shown: "Resumed after a pause." when the step finished, "Paused: the current step was stopped before it finished." when it was cut off. The next provider request SHALL hold every saved message once, then the note, also after a new runtime process reopens the session.

#### Scenario: A resumed run sends the saved step once, also after a restart

- **WHEN** a driver session's run is ended by a pause after a step with two tool calls, and a new driver on the same files reopens the session and resumes it with the finished-step note
- **THEN** the model gets exactly one request, whose messages are the user message, the assistant message, the two tool results and the note "Resumed after a pause.", each exactly once and in that order
- **AND** when a second session's run is stopped during its tool calls and resumed with the cut-off note, its request holds one result for each tool call and the note "Paused: the current step was stopped before it finished." exactly once
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/thread-pause.test.mts "a resumed run sends the saved step once, also after a restart"'`

### Requirement: Resume delivers waiting thread messages before queued messages

A thread message is a message from another thread, a child completion notice, or an epic workflow or pi-gui message. When Resume continues a thread, its first model request SHALL end with the Resume note, then every waiting thread message in the order it arrived. The user's messages and scheduled runs SHALL follow in later requests, in queue order. Each SHALL reach the model exactly once.

#### Scenario: Resume sends waiting thread messages with the note and queued messages after them

- **WHEN** a driver session's run is ended by a pause after a step with one tool call, its queue is then set to the user follow-up "u1", the thread message "T1", the follow-up "s1" with no thread message details, and the thread message "T2", and the session is resumed with the note "Resumed after a pause."
- **THEN** the model's first request after the resume ends with the tool result, "Resumed after a pause.", "T1" and "T2", in that order, and holds neither "u1" nor "s1"
- **AND** the model's last request of the run holds "u1" and then "s1" after "T2", and each of the five texts appears in it exactly once
- **AND** the transcript holds "T1" and "T2" as `custom` items of type `pi-gui.thread-message` with the details they were sent with, and the queue is empty at the end
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/thread-pause.test.mts "resume sends waiting thread messages with the note and queued messages after them"'`

### Requirement: Pause and Resume on a top-level thread cover its whole tree

A top-level thread has no parent thread and is no workflow's lead. Its tree SHALL be the thread and, recursively, its child threads and its workflow's leads. Pause SHALL ask every running thread of the tree to pause. Resume SHALL continue each thread whose run the pause ended, as the user's start. Only the top-level thread's header SHALL offer Pause, Stop now and Resume; a child's header SHALL link to it. A run a pause ended SHALL send no completion notice until its continued run ends.

#### Scenario: A parent and its child pause together and resume together

- **WHEN** thread A calls `create_child_thread` in an earlier step, its child C calls `create_child_thread` in an earlier step of its own, the next model replies of A, C and grandchild G each with one tool call are held, and the user clicks "Pause" in A's thread header
- **THEN** the sidebar rows of A, C and G have `data-sidebar-indicator="pausing"` and a status mark titled "Pausing - finishing current step", A's header shows that text and a "Stop now" button, and with G selected G's header shows "Pausing - finishing current step" and no "Stop now" button
- **AND** after C's and G's replies are released and before A's is, the rows of C and G have `data-sidebar-indicator="user-paused"` and A's row still has `data-sidebar-indicator="pausing"`
- **AND** after A's reply is released, the three rows have `data-sidebar-indicator="user-paused"` and a status mark titled "Paused", A's header shows "Paused" and a "Resume" button, and the model gets no further request for A, C or G within 3 seconds
- **AND** the "Paused" status mark's computed border colour equals the value of the CSS variable `--muted-strong` on the document root, and neither its border colour, its background colour nor the text colour of the "Paused" header chip equals the value of `--status-error`
- **AND** with C selected, and then with G selected, the header shows "Paused" and A's title as a link and no "Pause", "Stop now" or "Resume" button, and clicking the link selects A
- **AND** A's transcript holds no completion notice for C
- **AND** after the turn limit is set to 1, another thread D's model reply is held open so D holds the only slot, and the user clicks "Resume" in A's header, A, C and G each get exactly one next request while D's reply is still held, and each holds that thread's tool result exactly once and ends with the note "Resumed after a pause."
- **AND** after C's continued run ends with the reply "C done 5R", A's transcript holds exactly one notice for C, and it contains "C done 5R"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-pause.spec.ts -g "a parent and its child pause together and resume together"`

#### Scenario: A pause on a workflow thread covers its running leads and starts no new lead

- **WHEN** workflow thread W has a running subtask lead L, L has a running child M, and the workflow with concurrency 3 has two waiting subtasks with no dependencies
- **THEN** the pause tree of W is W, L and M, the pause root of L and of M is W, L is not a top-level thread, and a pause asked for L is refused
- **AND** after W's tree is paused, the owner has asked L and M to pause, L and M are pausing, and the workflow runner starts no subtask
- **AND** after L's and M's runs are reported as ended by the pause, L and M are paused and not cut off
- **AND** after W's tree is resumed, the owner continues L and M with the note "Resumed after a pause.", and the runner then starts both waiting subtasks in ordinal order
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-pause.spec.ts -g "a pause on a workflow thread covers its running leads and starts no new lead"`

### Requirement: Every thread of a pausing or paused tree shows its pause state

Every thread of a pausing or paused tree SHALL show a pause state, whether it ran at the pause or not. A thread that runs SHALL show "Pausing - finishing current step" until its run ends, then "Paused". A thread that does not run SHALL show "Paused" at once. The top-level thread SHALL show "Pausing - finishing current step" while any thread of its tree runs, then "Paused". The tree's threads come from its links, also after a restart.

#### Scenario: Idle threads of a paused tree show Paused at once and the top-level thread waits for all

- **WHEN** top-level thread R has children C1 and C2, C1 has a child G1, R and C1 run, C2 and G1 are idle, and the pause owner pauses R
- **THEN** the owner's views are R pausing, C1 pausing, and C2 and G1 paused, and the views of C1, C2 and G1 name R as their top-level thread
- **AND** after C1's run is reported as ended by the pause, C1 is paused and R is still pausing, and after R's run ends the same way, R is paused
- **AND** the paused count is 0 while R is pausing and 1 after, and only R and C1 are continued on Resume
- **AND** a new owner that loads the saved file with the same links gives R, C1, C2 and G1 the view paused, and after a link from C2 to a new child G2 is added, G2 is paused too
- **AND** after Resume no thread of the tree has a view
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-pause.spec.ts -g "idle threads of a paused tree show Paused at once and the top-level thread waits for all"`

### Requirement: A paused tree starts nothing until Resume

No thread of a pausing or paused tree SHALL start a run until Resume, also for the user's own message. A run granted before the pause that starts after it SHALL be asked to pause at once. Every message to it SHALL wait: the user's messages and scheduled runs as queued, thread messages out of sight. On Resume each SHALL arrive once, thread messages first. A paused thread SHALL hold no turn slot and show no turn gate wait, and Resume anyway SHALL NOT start it.

#### Scenario: Messages to a paused tree wait out of sight or as queued, and arrive once on Resume

- **WHEN** thread A is idle, its child C, made by `create_child_thread` in A's earlier run, has a held model reply with one tool call, C's own child G, made by `create_child_thread` in C's earlier step, has a held final text reply "G done 2W", and a scheduled task with the instruction "Ping SCHED 3" is bound to C
- **THEN** A's thread header shows "Pause", and after the user clicks it, C's row has `data-sidebar-indicator="pausing"` and A's header shows "Stop now"
- **AND** after G's reply is released, G's run ends, G's row has `data-sidebar-indicator="user-paused"` while A's row still has `data-sidebar-indicator="pausing"`, and with G selected its header shows "Paused" and A's title as a link and no "Pause", "Stop now" or "Resume" button; and with C selected the view has no `queued-composer-message` row and C's transcript has no `thread-message-row` whose `thread-message-preview` reads "Run ended: completed"
- **AND** after C's reply is released, the rows of A and C have `data-sidebar-indicator="user-paused"` and A's header shows "Resume"
- **AND** after the test fires the due scheduled tasks, C's view shows exactly one `queued-composer-message` row, and it reads "Ping SCHED 3"
- **AND** after the user sends "user note 1" in A's composer and the test runs `send_message_to_thread` from another thread B to A with "agent note A1" and to C with "agent note 2", both tools return the status `queued`, A's view shows exactly one `queued-composer-message` row, which reads "user note 1", C's view still shows only the "Ping SCHED 3" row, neither composer holds any of these texts, and the model gets no request for A or C within 3 seconds
- **AND** after the user clicks "Resume" in A's header, the rows of A, C and G have no `data-sidebar-indicator` of `pausing` or `user-paused`, and A's requests hold "agent note A1" and then "user note 1", each exactly once
- **AND** C's first request after Resume ends with "Resumed after a pause.", the notice with "G done 2W", and "agent note 2", in that order, and C's last request holds "Ping SCHED 3" after them, each of the four exactly once
- **AND** C's transcript then has one `thread-message-row` whose preview reads "Run ended: completed" and one whose preview reads "agent note 2", A's has one whose preview reads "agent note A1", and no `.timeline-item__bubble` element contains "agent note 2" or "agent note A1"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-pause.spec.ts -g "messages to a paused tree wait out of sight or as queued, and arrive once on Resume"`

#### Scenario: The turn gate holds every start of a paused tree

- **WHEN** the limit is 2, the load pause is on and the load is high, thread P is in a paused tree, and starts for P are requested by the user, an agent and a schedule
- **THEN** none of P's starts is granted, P has no wait reason, and starts for two other threads are granted, so P holds no slot
- **AND** after the load turns normal and "Resume anyway" is asked for P, P's starts are still not granted
- **AND** a main start for thread Q that waits for a slot is rejected as paused when Q's tree is paused
- **AND** after P's tree is resumed and a slot frees, P's starts are granted in the order they asked
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/turn-gate.spec.ts -g "the turn gate holds every start of a paused tree"`

### Requirement: Stop now cuts the steps off and the tree stays resumable

"Stop now" SHALL interrupt the current steps of every pausing thread of the tree at once. It SHALL keep each thread's queued messages. The tree SHALL then be paused. Each thread whose step was cut off SHALL continue on Resume with the note "Paused: the current step was stopped before it finished.".

#### Scenario: Stop now pauses at once and Resume says the step was cut off

- **WHEN** thread A's model reply is held, the user clicks "Pause" in A's header, sends "after stop 6" in A's composer, and clicks "Stop now"
- **THEN** A's row has `data-sidebar-indicator="user-paused"`, A's header shows "Paused" and "Resume", and A's composer still shows "after stop 6" as queued
- **AND** after the user clicks "Resume", A's next request holds "Paused: the current step was stopped before it finished." exactly once and not "Resumed after a pause.", and A's requests then hold "after stop 6" exactly once
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-pause.spec.ts -g "stop now pauses at once and Resume says the step was cut off"`

### Requirement: Pause all and Resume all

The sidebar's Threads section SHALL show "Pause all" while any top-level tree that is not paused has a running thread. Pause all SHALL pause every such tree and no other. While any tree is paused, the sidebar SHALL show "N paused threads" ("1 paused thread" for one), where N counts top-level threads whose whole tree has stopped, not their child threads, with a "Resume all" button. Resume all SHALL resume every paused tree.

#### Scenario: Pause all pauses running trees only and Resume all resumes them

- **WHEN** top-level threads A and B each have a held model reply with one tool call, top-level thread D is idle, and the user clicks "Pause all"
- **THEN** before the click, A's header shows "Pause" and D's header shows no "Pause" button
- **AND** after the click, A and B show "Pausing - finishing current step" and D shows no pause state
- **AND** after both replies are released, the sidebar shows "2 paused threads" and "Resume all", and "Pause all" is gone
- **AND** after the user clicks "Resume all", A and B each get exactly one next request, and the sidebar no longer shows "paused threads"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-pause.spec.ts -g "pause all pauses running trees only and resume all resumes them"`

### Requirement: Pause state is saved and survives a restart

The app SHALL save each pausing or paused tree in `thread-pauses.json` on every change. For each thread to continue it SHALL save whether the step was cut off. A thread SHALL count as cut off from its pause request until its run is reported as ended by the pause. A run that ends with a final reply or an error SHALL leave nothing to continue. After a restart every saved tree SHALL be paused. A file that does not decode SHALL stay unchanged, and pause and resume SHALL fail.

#### Scenario: A pausing tree records which runs to continue and how

- **WHEN** a tree with threads T1, T2, T3, T4 and T5 running, each with one queued message, is paused, T1's run is then reported as ended by the pause, T2's run ends with a final reply, T4's runtime process crashes, and Stop now is asked for the tree while T3 and T5 still run
- **THEN** Stop now cancels exactly T3 and T5, each with its queue kept, and their queued messages are unchanged
- **AND** when T6, which was not running at the pause, then starts a run, the owner asks T6 to pause at once and lists it as cut off
- **AND** the tree is pausing until the last of those runs ends, and then paused
- **AND** the saved file then lists T1 as not cut off, T3, T4 and T5 as cut off, and does not list T2
- **AND** a file saved while T1 was still running, loaded by a new owner, gives a paused tree with T1 cut off
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-pause.spec.ts -g "a pausing tree records which runs to continue and how"`

#### Scenario: The pause file decodes strictly and is never overwritten when bad

- **WHEN** the pause store saves a paused tree and a new store loads it
- **THEN** the new store returns the same tree
- **AND** when the file holds an unknown field, and in a second run version 2, loading fails with an error that names `thread-pauses.json`, a pause request then fails with that error, and the file's bytes are unchanged
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-pause.spec.ts -g "the pause file decodes strictly and is never overwritten when bad"`

### Requirement: A paused tree's queue is saved and survives a restart and a crash

The app SHALL save the waiting messages of every thread of a pausing or paused tree, attachments and thread messages included, on every change, and remove them once Resume has handed them over. After a restart they SHALL wait as before the quit, and Resume SHALL deliver them as within one run. A runtime crash SHALL leave them queued and saved, not moved into the composer. A saved queue that does not decode SHALL stay unchanged, and Resume of its tree SHALL fail with an error naming it.

#### Scenario: A saved queue keeps its attachments and is never overwritten when bad

- **WHEN** the pause store saves a paused tree whose thread T has the queued messages "first", with an image attachment and marked `literal`, "second" from another thread, and "third" from an epic workflow with an app sender and no sender thread ids, and a new store loads it
- **THEN** the new store returns T's three messages in order, with the same ids, texts, modes, `literal` marks, thread message details and image data
- **AND** when T's thread also holds the thread message "fourth" that a Stop held for its next run before the pause, the saved queue lists "fourth" before "second" and "third", once
- **AND** after T's queue is emptied by Resume, a new store loads no queue for T
- **AND** when T's saved queue holds an unknown field, a new store still loads the tree, Resume of T's tree fails with an error that names T's queue file, the file's bytes are unchanged, and another tree still pauses and resumes
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-pause.spec.ts -g "a saved queue keeps its attachments and is never overwritten when bad"`

#### Scenario: A crash during a pause keeps the queue and Resume delivers it once

- **WHEN** thread A has a child C made by `create_child_thread`, which runs in A's runtime process, C's model reply with one tool call is held, A's step runs the project extension tool `crash_on_signal`, and the test runs `send_message_to_thread` from another thread B to C with "held C 4", which returns the status `queued`
- **AND** the test runs `stop_child_thread` from A for C with the reason "test stop 4", C becomes idle, and then the user clicks "Pause" in A's header, after which C's row has `data-sidebar-indicator="user-paused"` at once and, with C selected, its header shows "Paused" and A's title as a link
- **AND** C shows "Paused" while A still pauses, the test runs `send_message_to_thread` from B to C with "queued C 5", the user sends "queued 9" in A's composer, and the test then lets the tool abort A's runtime process
- **THEN** A and C show "Paused", A's view shows exactly one `queued-composer-message` row, which reads "queued 9", C's view shows no `queued-composer-message` row, and neither composer holds "held C 4", "queued C 5" or "queued 9"
- **AND** after the user clicks "Resume", A's next request holds "Interrupted: the pi runtime stopped unexpectedly" and "Paused: the current step was stopped before it finished." exactly once each, and A's requests hold "queued 9" exactly once
- **AND** C's requests after Resume hold "held C 4" and then "queued C 5", each exactly once, and no "Interrupted: the pi runtime stopped unexpectedly", and C's transcript then has one `thread-message-row` whose preview reads "held C 4" and one whose preview reads "queued C 5"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-pause.spec.ts -g "a crash during a pause keeps the queue and Resume delivers it once"`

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
