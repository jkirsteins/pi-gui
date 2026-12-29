## ADDED Requirements

### Requirement: The phone gets the open workflow thread's board as the desktop computes it

When the open thread is a workflow thread, the phone SHALL get its board, computed by the desktop's own board function, and every change to it. Rows and attention items SHALL name a lead only when the phone lists it. Each design approval SHALL name its lead's thread and card. Other threads SHALL get no board. Long texts SHALL be cut so every message fits. Details are in design.md, Decisions 1, 2 and 4.

#### Scenario: The phone gets the workflow board as the desktop computes it, live

- **WHEN** the phone opens the workflow thread of the epic TASK-1 with concurrency 1 and the milestones "Plans" and "Checkout", whose subtasks (ID, title, ordinal, waits on, status) are: TASK-1.1 "First", 1, none, running, with the listed lead L that has an open confirm card "r1" titled "Approve design: First" with the message "Two scenarios."; TASK-1.2 "Second", 2, none, merged, whose lead is not a listed thread; TASK-1.3 "Third", 3, none, failed, with the error "Gate failed."; TASK-1.4 "Fourth", 4, TASK-1.1, waiting; TASK-1.5 "Fifth", 5, TASK-1.1 and TASK-1.3, waiting; TASK-1.6 "Sixth", 6, TASK-1.2, waiting
- **THEN** the snapshot's `workflow` has `parent_task` "TASK-1", `total` 6, `merged` 1, `needs_you` 1, `running` 0, `failed` 1, `slots` 1 and `concurrency` 1
- **AND** its attention list is TASK-1.3 `failed` without a lead, then TASK-1.1 `needs_you` with the lead L
- **AND** its steps are "Plans" with the rows TASK-1.1 (`needs_you`, "Needs you", lead L), TASK-1.2 (`done`, "Done", no lead) and TASK-1.3 (`failed`, "Failed", error "Gate failed."), and "Checkout" with `after` ["TASK-1.1"] and the rows TASK-1.4 (`waiting`, "Waiting"), TASK-1.5 (`waiting`, "Blocked: TASK-1.3 ended without a merge") and TASK-1.6 (`queued`, "Ready - queued")
- **AND** its approvals are one item with the thread L, the card "r1", the title "First" and the message "Two scenarios."
- **WHEN** another thread's title changes; then L's card "r1" closes
- **THEN** the first change has no `workflow` key
- **AND** the second change's `workflow` has TASK-1.1 as `running` "Running", the attention list TASK-1.3 only, `needs_you` 0, `running` 1 and no approvals
- **WHEN** the phone opens a thread that is not a workflow thread
- **THEN** its snapshot has no `workflow`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "the phone gets the workflow board as the desktop computes it, live"`

#### Scenario: A large board is cut and every message still fits

- **WHEN** the phone opens, among 400 listed threads, a workflow thread whose intent is 20000 bytes of "é", with 37 failed subtasks that each have a 300-character title and a 5000-character error, and 3 running subtasks whose leads each have an open design approval card with a 20000-byte message
- **THEN** every message the phone gets is at most 65519 bytes
- **AND** the phone gets the intent and the board, in the snapshot or in changes with the snapshot's `seq`
- **AND** every row title in the board is at most 120 characters, every error ends with " [trimmed]" and is at most 512 bytes plus the suffix, and every approval message ends with " [trimmed]" and is at most 1024 bytes plus the suffix
- **WHEN** the phone opens a workflow thread with 1000 subtasks that each have a 120-character title
- **THEN** it gets no board, every message is at most 65519 bytes, and every listed thread still arrives
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-view.spec.ts -g "a large board is cut and every message still fits"`
