## MODIFIED Requirements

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
