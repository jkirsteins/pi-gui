## MODIFIED Requirements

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

- **WHEN** an epic workflow thread W has a running subtask lead L for TASK-1.2, and at the start of L's run a `before_agent_start` hook of a project extension awaits `ctx.ui.select("Which store?", ["Disk", "Memory"])` with no signal and no timeout, so W's scripted model gets the card as a message and puts it to the user as its own card "About: Which store?", which W shows
- **AND** the window calls `cancelCurrentRun` with W selected
- **THEN** L has the status `idle` within 15 seconds, and W shows no question card that contains "Which store?"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "stop on a workflow thread ends a lead that waits on a question"`
