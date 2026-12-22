# thread-stop Specification

## Purpose

TBD - created by archiving change top-level-stop. Update Purpose after archive.

## Requirements

### Requirement: Sub-threads are marked by the top-level rule

A sub-thread SHALL be a thread that is not top-level by the rule Pause uses (`isTopLevel` in `apps/desktop/electron/thread-pause/pause-tree.ts`): a child thread at any depth, an epic workflow's subtask lead, and every thread below a lead. Main SHALL compute the sub-threads once per state change from the same links the pause owner reads (`orchestrationChildren` and `workflows`), and SHALL set `subThread: true` on the session record of every sub-thread and of no other thread.

#### Scenario: Sub-thread marks follow the top-level rule

- **WHEN** workflow thread W has subtask leads L1 and L2, L1 has a child D, D has a child G, top-level thread A has a child C, thread X has no links, and the sub-thread keys are computed for these links
- **THEN** they are exactly L1, L2, D, G and C
- **AND** for each of W, L1, L2, D, G, A, C and X, it is a sub-thread exactly when `isTopLevel` is false for it
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-stop.spec.ts -g "sub-thread marks follow the top-level rule"`

### Requirement: A sub-thread offers no Stop and main refuses to stop it

The composer of a thread marked `subThread` SHALL show no "Stop run" button and SHALL send main no stop request, also on Enter in an empty message box while the thread runs. Main SHALL ignore a cancel-run request for a sub-thread: the thread and the threads below it keep running, with their queues and questions. The user SHALL still be able to send messages to a sub-thread.

#### Scenario: A running sub-thread shows no Stop, ignores a stop request and still takes messages

- **WHEN** top-level thread A calls `create_child_thread` in an earlier step, its child C calls `create_child_thread` in an earlier step of its own, and the next model replies of A, C and grandchild G are held
- **THEN** in the window's state A has no `subThread` mark and C and G have `subThread: true`
- **AND** with A selected and an empty composer the send button is labelled "Stop run"
- **AND** with C selected, and then with G selected, the view has no button named "Stop run", the send button is labelled "Send message" and is disabled, and after the user presses Enter in the empty composer main has received no `cancelCurrentRun` request
- **AND** after the user sends "queued C 6" in C's composer and the window then calls `cancelCurrentRun` with C selected, C and G still have the status `running` 2 seconds later and C's view still shows a `queued-composer-message` row that reads "queued C 6"
- **AND** after the held replies are released and C is idle, the user sends "after C 8" in C's composer and the model gets a request for C whose last user message is "after C 8"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-stop.spec.ts -g "a running sub-thread shows no Stop, ignores a stop request and still takes messages"`

### Requirement: The phone cannot stop a sub-thread

The phone's `stop` command for a sub-thread SHALL get `ok` false with the error "Stop works only on a top-level thread." and SHALL NOT reach the conversation. The phone SHALL ask main's thread links whether the thread is a sub-thread, not the `subThread` mark of its snapshot row, because a refresh can replace the rows before the marks return. A `stop` for a top-level thread SHALL work as before.

#### Scenario: A phone stop for a sub-thread is refused

- **WHEN** the phone command handler, with a fake conversation that records calls and reports thread "sub" as a sub-thread, gets `stop` for the running thread "sub", whose snapshot row has no `subThread` mark, and then `stop` for a running top-level thread
- **THEN** the first gets `ok` false with the error "Stop works only on a top-level thread.", the second gets `ok` true, and the fake records exactly one stop, for the top-level thread
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-commands.spec.ts -g "a phone stop for a sub-thread is refused"`

### Requirement: Stop on a top-level thread stops its whole tree

Stop on a top-level thread, from the window or the phone, SHALL stop every thread of its pause tree (`pauseTreeOf`), workflow subtask leads and their workers included. For every thread of the tree, a start waiting at the turn gate SHALL be dropped, its open questions SHALL be closed (a workflow lead's too), and its run and queue SHALL be stopped as Stop does. Every thread below the top SHALL also have its parent's notice forgotten. No thread of the tree SHALL start a run because of the Stop.

#### Scenario: A stop on a workflow thread covers its leads and their workers, and a sub-thread's stop is refused

- **WHEN** workflow thread W has subtask leads L1 and L2, L1 has a child D, D has a child G, top-level thread X has a child Y, and the tree stop is asked for W with a host that records calls
- **THEN** the host got `stopTop` once, for W, and `stopBelow` once each for L1, L2, D and G, and no call for X or Y
- **AND** when the tree stop is then asked for L1, for D and for G, each is refused and the host records no call
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-stop.spec.ts -g "a stop on a workflow thread covers its leads and their workers"`

#### Scenario: Stop on a top-level thread drops its own start waiting at the turn gate

- **WHEN** the turn slot cap is 1, top-level thread A is running with a held reply, top-level thread B is idle, and `send_message_to_thread` from A to B with "Hello B 3" returns the status `waiting`, so B waits for a slot
- **AND** the window calls `cancelCurrentRun` with B selected, and A's held reply is then released
- **THEN** B has no turn wait right after the call, and for 3 seconds after A is idle the model gets no request whose messages hold "Hello B 3"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/turn-gate.spec.ts -g "stop on a top-level thread drops its own start waiting at the turn gate"`

#### Scenario: Stop on a workflow thread ends a lead that waits on a question

- **WHEN** an epic workflow thread W has a running subtask lead L for TASK-1.2, and at the start of L's run a `before_agent_start` hook of a project extension awaits `ctx.ui.select("Which store?", ["Disk", "Memory"])` with no signal and no timeout, so W shows a question card "Which store?"
- **AND** the window calls `cancelCurrentRun` with W selected
- **THEN** L has the status `idle` within 15 seconds, and W shows no question card that contains "Which store?"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "stop on a workflow thread ends a lead that waits on a question"`

### Requirement: A Stop wakes no thread of the tree

Stopping a tree SHALL deliver no "[Worker run ended]" notice to any thread of the tree, so no parent starts a run on it and no worker is restarted.

#### Scenario: Stop on a top-level thread ends every run below it and sends no notice

- **WHEN** top-level thread A calls `create_child_thread` in an earlier step, its child C calls `create_child_thread` in an earlier step of its own, A's and grandchild G's next model replies are held, C's next model reply calls a project extension tool that opens a choice card with `ctx.ui.select`, so a question card is open in C, the user sends "queued G 7" in G's composer, and the user then selects A and clicks "Stop run"
- **THEN** A, C and G have the status `idle`, C has no open question card, and G's view shows no `queued-composer-message` row
- **AND** for 3 seconds after the click the model gets no request for A, C or G, and no request holds "queued G 7" or "[Worker run ended]"
- **AND** neither A's nor C's transcript has a `thread-message-row` whose `thread-message-preview` starts with "Run ended"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-stop.spec.ts -g "stop on a top-level thread ends every run below it and sends no notice"`
