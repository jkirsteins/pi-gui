# turn-slots Specification

## Purpose

Limit how many agent turns run at once. A turn an agent, workflow or schedule starts waits at a gate in main when every slot is in use, shows why, and starts on its own; the user's own sends always start, and a turn waiting for the user holds no slot.

## Requirements

### Requirement: The gate counts turns and keeps the thread's own state

When the limit is on, a gate SHALL count turns running at once across all projects. A thread holds a slot while its turn runs with no question open for the user, and from a granted start until it runs. Waiting starts SHALL be granted oldest task first (see "Waiting starts go to the oldest started task first"). A start to a running thread SHALL need no slot. Starts the user makes SHALL pass at once and count, except in a paused tree. Holding a start SHALL NOT change a thread's status or queue.

#### Scenario: Who holds a slot and who gets the next one

- **WHEN** the limit is 2, thread A runs, thread B runs with a question open, thread C is idle, and agent starts are requested for D, then E, then D again
- **THEN** the first start for D is granted at once and holds a slot before D runs, the start for E is held with the reason "slot", and the second start for D waits without a reason and passes without a slot once D runs
- **AND** while E is held, a start for a message the user queued in C is granted at once
- **AND** after B's question closes while B's turn still runs, the ends of A's and D's turns leave E held, because B and C's granted start hold both slots before C runs
- **AND** after C runs and its turn ends, E is granted
- **AND** no thread's status or queued messages changed when a start was held or granted
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/turn-gate.spec.ts -g "the gate counts running turns without an open question and grants held starts in order"`

### Requirement: An agent start over the limit waits visibly at the gate

A turn that an agent, an epic workflow, a scheduled task or a child completion notice starts SHALL wait at the gate while every slot is in use, except the first message of a thread that `start_thread` started. The thread SHALL show "Waiting for a free slot" in its sidebar row (`data-sidebar-indicator="slot"`) and header, and start on its own when a slot frees. Its messages SHALL arrive in order, once each. `create_child_thread` and `send_message_to_thread` SHALL return at once and say it waits.

#### Scenario: A child started over the limit waits visibly and starts when a slot frees

- **WHEN** the limit is 1, the user's message in thread A gets a reply that the test holds open, and the test then runs `create_child_thread` for A with a brief, and `send_message_to_thread` from A to that child with a follow-up
- **THEN** both tools return while A's reply is still held, `create_child_thread` with the initial prompt status `waiting` and `send_message_to_thread` with the status `waiting`
- **AND** the child's sidebar row has `data-sidebar-indicator="slot"` and a status mark titled "Waiting for a free slot", and with the child selected the thread header shows "Waiting for a free slot" and the composer shows no queued message
- **AND** the user's message in a third thread C, whose reply the test also holds open, starts C's turn at once
- **AND** after A's reply is released the child still waits and A has no completion notice for it, and after C's reply is released the child's turn starts, its transcript shows the brief and then the follow-up, each exactly once, it gets its reply, its header no longer shows "Waiting for a free slot", and A then gets exactly one completion notice for it
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/turn-gate.spec.ts -g "a child started over the limit waits visibly and starts when a slot frees"`

#### Scenario: The prompt starts at once when every turn slot is taken

- **WHEN** the turn slot cap is 1, a thread "Slot holder" in a git project runs a turn whose scripted reply the test holds open, and "Slot holder" calls `start_thread` with title "Slot skip 8S" and prompt "Tool initial prompt"
- **THEN** while the reply of "Slot holder" is still held, the tool result has no error and has no `deliveryStatus`, and the new session's first model request arrives with a first user message exactly equal to `formatThreadMessage({ project: <project name>, threadId: "<root workspaceId>:<Slot holder sessionId>", title: "Slot holder" }, "Tool initial prompt")`
- **AND** the sidebar row of "Slot skip 8S" never has `data-sidebar-indicator="slot"`
- **AND** when the user then selects "Slot skip 8S" and sends "User's later message" from its composer, a later model request of the new session holds that message, and the first model request of the new session does not
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/start-thread-tool.spec.ts -g "the start_thread prompt starts at once when every turn slot is taken"`

#### Scenario: Follow-ups held at the gate all arrive in order

- **WHEN** the limit is 1, the user's message in thread A gets a reply that the test holds open, the test runs `create_child_thread` for A with a brief whose reply the test also holds open, and then runs `send_message_to_thread` from A to that child six times, with "Burst one" to "Burst six"
- **THEN** `create_child_thread` returns the initial prompt status `waiting` and each `send_message_to_thread` returns the status `waiting`
- **AND** after A's reply is released, the child's turn starts, and main's queue of the child, read through the main-process test hook, ends with the message "Burst six" while the child's reply is still held
- **AND** after the child's reply is released, the child goes idle within 30 s, and its user messages, counting each thread message by its body, are exactly the brief followed by "Burst one" to "Burst six" in that order
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/turn-gate.spec.ts -g "follow-ups held at the gate all arrive in order"`

### Requirement: A turn waiting for the user holds no slot

The gate SHALL NOT count a running turn toward the limit while its thread has a question or prompt open for the user. This includes the `ask_user` question of an epic workflow's subtask lead, which the user answers in the workflow thread or the workflow lead answers. When the question closes, the turn SHALL go on without waiting and count again.

#### Scenario: A turn with an open question frees its slot

- **WHEN** the limit is 1, thread A's turn is blocked in a project extension tool that asks the user to choose, and the test runs `send_message_to_thread` from thread C to idle thread B
- **THEN** B's turn starts at once and B gets its reply while A's question is still open
- **AND** after the user picks an option in A, A's turn finishes
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/turn-gate.spec.ts -g "a turn with an open question frees its slot"`

### Requirement: The user can resume a waiting thread

The thread header of a thread whose start waits for a slot or is held for high load SHALL show a "Resume anyway" button. Clicking it SHALL open the gate for that thread at once, whatever the limit and the load. The turn SHALL count toward the limit.

#### Scenario: Resume anyway starts a waiting thread at once

- **WHEN** the limit is 1, the user's message in thread A gets a reply that the test holds open, and thread B waits for a slot after the test runs `send_message_to_thread` from A to B
- **THEN** clicking "Resume anyway" in B's thread header starts B's turn while A's reply is still held, and B gets its reply
- **AND** B's thread header and sidebar row then show no waiting state
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/turn-gate.spec.ts -g "resume anyway starts a waiting thread at once"`

### Requirement: A queued message asks the gate before it starts a turn

When a thread is idle and has a queued message, the session driver SHALL ask the gate before that message starts a turn, and SHALL start it only after the gate grants it. When the thread's queue empties, or another turn starts in the thread, while the request is pending, the driver SHALL withdraw the request and start nothing for it.

#### Scenario: A queued message starts only after its slot is granted

- **WHEN** an idle session has a slot gate that the test controls, and a message is queued for it
- **THEN** the gate is asked once, with the session and the message's id, and the message does not start a turn until the test grants the slot, after which it starts exactly once
- **AND** when another message is then queued and the queue is emptied while its request is pending, the request is aborted, no turn starts, and the gate's next request is for the next message queued, not for the withdrawn one
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/queued-start-gate.test.mts "a queued message starts only after its slot is granted"'`

### Requirement: Agent turns are configured in Settings

The system SHALL offer a Settings page "Agent turns" with the switches "Limit turns at once" and "Pause when the machine is busy", and the numbers "Turns at once", "Pause above", "Resume below" and "Resume after". A new profile SHALL start with the limit on at 5, the load pause off, 2.0, 1.5 and 60 seconds. A value out of range, or "Resume below" not lower than "Pause above", SHALL NOT be saved, and the page SHALL say why. The values SHALL survive a restart.

#### Scenario: The settings default, refuse a bad value and survive a restart

- **WHEN** the app starts with a new profile and the user opens Settings, then "Agent turns"
- **THEN** "Limit turns at once" is on with "Turns at once" 5, "Pause when the machine is busy" is off, and the numbers read 2.0, 1.5 and 60
- **AND** after the user sets "Turns at once" to 3, turns "Pause when the machine is busy" on and enters 2.5 in "Resume below", the page shows "Resume below must be lower than Pause above"
- **AND** after the app restarts with the same profile, "Turns at once" is 3, "Pause when the machine is busy" is on and "Resume below" is 1.5
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/turn-gate.spec.ts -g "the agent turns settings default, refuse a bad value and survive a restart"`

### Requirement: Waiting starts go to the oldest started task first

A task SHALL be a top-level thread plus all its descendant child threads, at any depth. A task starts when one of its threads first runs or is granted a start. When a slot frees, the gate SHALL grant the waiting start of the task that started first. Starts of tasks that have not started SHALL come after, in the order their tasks first asked. Within one task, starts SHALL keep the order they asked. A slot that older tasks do not need SHALL go to a newer task at once.

#### Scenario: An older task's hand-off passes newer waiting starts

- **WHEN** the limit is 2, top-level thread A runs and then top-level thread B runs, A1 is a child of A and A11 is a child of A1, B1 is a child of B, and agent starts are requested in this order: B1, A11, new top-level thread N, new top-level thread M
- **THEN** all four starts wait with the reason "slot"
- **AND** after A's turn ends, A11 is granted, although B1 asked first
- **AND** after A11 runs and B's turn ends, B1 is granted before N
- **AND** after B1 runs and A11's turn ends, N is granted at once while A has no waiting start, and M still waits with the reason "slot"
- **AND** after N runs, the user's own message starts new top-level thread U, and an agent start for U1, a child of U, waits with the reason "slot"; when B1's turn ends nothing is granted, and when N's turn ends U1 is granted and M still waits with the reason "slot": a started task goes ahead of a task that has not started, even one that asked earlier
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/turn-gate.spec.ts -g "waiting starts go to the oldest started task first"`

### Requirement: A task keeps its place until its whole tree has been idle for 30 seconds

A task SHALL keep its place in the order while any of its threads runs (also with a question open for the user), waits at the gate, or has a queued message. When none of these holds for any of its threads, the task is idle. A task that has been idle for 30 seconds SHALL lose its place, even when it becomes busy again later. Its next start SHALL then count as a new start. An idle time shorter than 30 seconds SHALL NOT cost the place.

#### Scenario: Short gaps, open questions and queued messages keep the place, 30 idle seconds lose it

- **WHEN** the limit is 1, a fake clock reads 0 seconds, top-level thread A runs and then top-level thread B runs, and A's turn ends at 0 seconds; A1 to A4 are children of A, B1 to B3 are children of B, and C1 is a child of top-level thread C
- **THEN** at 20 seconds, agent starts for B1 and then A1 wait with the reason "slot", and when B's turn ends at 21 seconds, A1 is granted: 21 idle seconds did not cost A its place
- **AND** after A1 runs and opens a question at 22 seconds, B1 is granted and runs; at 100 seconds agent starts for B2 and then A2 wait, and when B1's turn ends while A1's question is still open, A2 is granted: a thread running with an open question kept A's place
- **AND** after A2 runs, A1's question closes and A1's turn ends, and at 110 seconds A2's turn ends with a message queued in A2, B2 is granted and runs; at 150 seconds agent starts for B3 and then A3 wait, and when B2's turn ends, A3 is granted: the queued message kept A's place for 40 seconds
- **AND** after A3 runs, and at 155 seconds the queued message is removed and A3's turn ends, B3 is granted, runs and ends at 156 seconds; after top-level thread C runs at 160 seconds and at 186 seconds agent starts for A4 and then C1 wait, when C's turn ends C1 is granted and A4 still waits with the reason "slot": after 31 idle seconds A4 counts as a start of a new task
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/turn-gate.spec.ts -g "a task keeps its place until its whole tree has been idle for 30 seconds"`

### Requirement: The load floor is set in Settings

The "Agent turns" Settings page SHALL show the number "Always allow at least" in the "Machine load" group. It SHALL be a whole number from 1 to 50, and a new profile SHALL start with 1. A value out of range SHALL NOT be saved, and the page SHALL say why. The value SHALL survive a restart. Saved settings without it SHALL load with 1.

#### Scenario: The floor defaults to 1, refuses a bad value and survives a restart

- **WHEN** the app starts with a new profile and the user opens Settings, then "Agent turns"
- **THEN** "Always allow at least" reads 1
- **AND** after the user enters 0 in "Always allow at least", the page shows "Always allow at least must be a whole number from 1 to 50", and after the user enters 2, the setting is saved as 2
- **AND** after the app restarts with the same profile, "Always allow at least" reads 2
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/turn-gate.spec.ts -g "the load floor setting defaults to 1, refuses a bad value and survives a restart"`

#### Scenario: Saved settings from before the floor load with the floor 1

- **WHEN** the app decodes saved UI state whose turn settings are only `cap: 3`
- **THEN** the turn settings are the defaults with `cap` 3 and `loadFloor` 1
- **AND** saved turn settings with `loadFloor` 4 decode with `loadFloor` 4, and saved turn settings with `loadFloor` 0, 51 or 2.5 are refused
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/turn-gate.spec.ts -g "saved turn settings without the load floor load with the floor 1"`
