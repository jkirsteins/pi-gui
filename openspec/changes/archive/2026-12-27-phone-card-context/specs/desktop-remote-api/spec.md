## ADDED Requirements

### Requirement: A mirrored question record reaches the phone with its card

Before main writes a mirrored question record (the question or its outcome) into a workflow thread or an entry point, it SHALL make that thread ready the way opening it in a window does: reload its transcript if main does not listen to it yet, open it, and listen to its events. So the record reaches the phone's open transcript as soon as it is written, also when no window opened the thread since the desktop started.

#### Scenario: The phone gets the record of a subtask card raised after a restart

- **WHEN** an epic workflow thread runs TASK-1, TASK-1.2's lead is done, and a project extension opens the choice "Which store?" with the context "Pick where the data lives." and the options "Disk" and "Memory" when TASK-1.3's lead starts
- **AND** the desktop restarts with another thread selected, a Rust test phone in interactive mode pairs and subscribes with the workflow thread's id, and no window opens the workflow thread
- **AND** a workflow tick starts TASK-1.3's lead
- **THEN** within 60 seconds the phone has received a push whose `cards` hold the card "Which store?" and a push whose transcript holds a `question` entry with the text "Which store?", no outcome and one section, without a new subscribe
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "the phone gets the record of a subtask card raised after a restart"`
