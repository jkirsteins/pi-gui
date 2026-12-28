## ADDED Requirements

### Requirement: The Done card waits for queued messages

`set_stage` with `stage: "done"` SHALL NOT show the Done card, or apply the lead's own Done decision, while the app's queue of the thread holds a message. All queued messages count: the user's messages, messages from other threads and shell commands. The stage SHALL stay as it is, and the plugin SHALL tell the agent to end its turn, handle the queued message and call `set_stage` again.

#### Scenario: A message queued before Done is handled first

- **WHEN** in the real app a lead's task is in monitor and its pull request is merged, the lead's reply is held, the user queues the shell command "!echo waited" and then "one more thing", and the released reply calls `set_stage` with `stage: "done"` and a summary
- **THEN** no Done card shows, the tool result says that a queued message waits and that the stage stays monitor
- **WHEN** the agent ends its turn, the shell command runs, and the agent gets "one more thing" and calls `set_stage` the same way in that turn
- **THEN** the Done card shows
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/archive-finished-task.spec.ts -g "a message queued before done is handled first"`

#### Scenario: A queued message holds back the lead's own Done decision

- **GIVEN** a lead in monitor with a merged pull request, whose Done decision is on "Lead decides", and a host that says whether a message is queued
- **WHEN** a message is queued and the lead calls `set_stage` with `stage: "done"`, a summary and its Done decision
- **THEN** the reply says that a queued message waits, no gate ran, no decision was posted, and the task state is unchanged
- **WHEN** in a second task the message is queued while the merged gate runs
- **THEN** the reply says that a queued message waits, the stage stays monitor and no decision was posted
- **WHEN** the queue is empty and the lead calls it again
- **THEN** the task is at done
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lead-decisions.test.ts "a queued message holds back the lead's own Done decision"`
