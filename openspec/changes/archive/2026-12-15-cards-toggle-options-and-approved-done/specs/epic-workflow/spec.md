## MODIFIED Requirements

### Requirement: The workflow thread shows its leads' cards to the user

Every open card of a workflow lead other than an `ask_user` question (confirm, pick and text prompts, including the design approval and the plan approval) SHALL show in the workflow thread, after the workflow thread's own cards, one at a time, labelled with the subtask's ID and title. The user's answer there SHALL answer the lead's own card.

#### Scenario: A lead's cards are answered in the workflow thread

- **WHEN** in the desktop app the workflow of TASK-1 runs with no edges and a project extension that makes TASK-1.2's lead open a confirm card "Approve design: A", TASK-1.3's lead open a pick card "Which store?" with the options "Disk" and "Memory", and TASK-1.4's lead open a text prompt "Which region?", and the user selects the workflow thread once all three are open
- **THEN** the workflow thread shows one `[data-question-card]`, whose `[data-testid="question-card-subtask"]` reads "TASK-1.2 Second" and that contains "Approve design: A", and no dialog
- **AND** after the user ticks "Confirm" and clicks Send, it shows only the card labelled "TASK-1.3 Third" with "Which store?"; after the user ticks "Disk" and clicks Send, it shows no question card and one dialog "Which region?" labelled "TASK-1.4 Fourth"; after the user types "eu" and submits, the extension's log shows that TASK-1.2's lead got confirmed, TASK-1.3's lead got "Disk" and TASK-1.4's lead got "eu"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a lead's cards are answered in the workflow thread"`

