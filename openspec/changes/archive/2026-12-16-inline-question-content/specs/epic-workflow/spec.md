## MODIFIED Requirements

### Requirement: The workflow thread shows its leads' cards to the user

Every open card of a workflow lead other than an `ask_user` question (confirmations, choices and text prompts, approvals included) SHALL show in the workflow thread, after its own cards, one at a time, labelled with the subtask's ID and title. The user's answer there SHALL answer the lead's card. A lead's confirmation or choice SHALL also be recorded in the workflow thread's transcript when it opens, with the subtask, and drawn like the thread's own questions. The lead keeps its own record.

#### Scenario: A lead's cards are answered in the workflow thread

- **WHEN** in the desktop app the workflow of TASK-1 runs with no edges and a project extension that makes TASK-1.2's lead open a confirm card "Approve design: A" with the tabs "Proposal" and "Design", TASK-1.3's lead open a pick card "Which store?" with the options "Disk" and "Memory", and TASK-1.4's lead open a text prompt "Which region?", and the user selects the workflow thread once all three are open
- **THEN** the workflow thread shows one `[data-question-card]`, whose `[data-testid="question-card-subtask"]` reads "TASK-1.2 Second" and that contains "Approve design: A", and no dialog
- **AND** the workflow thread's transcript has an open question record "Approve design: A" whose `[data-testid="question-record-subtask"]` reads "TASK-1.2 Second" and that shows the tabs "Proposal" and "Design", and an open question record "Which store?" labelled "TASK-1.3 Third"
- **AND** after the user ticks "Confirm" and clicks the send button, it shows only the card labelled "TASK-1.3 Third" with "Which store?"; after the user ticks "Disk" and clicks the send button, it shows no question card and one dialog "Which region?" labelled "TASK-1.4 Fourth"; after the user types "eu" and submits, the extension's log shows that TASK-1.2's lead got confirmed, TASK-1.3's lead got "Disk" and TASK-1.4's lead got "eu"
- **AND** the workflow thread's transcript then has exactly two question records with a subtask label, both collapsed: "Approve design: A" with the outcome "Confirm" and the label "TASK-1.2 Second", which expanded shows the tabs "Proposal" and "Design", and "Which store?" with the outcome "Disk" and the label "TASK-1.3 Third"
- **AND** after the user selects TASK-1.2's lead thread, its transcript has a question record "Approve design: A" with the outcome "Confirm" and no subtask label
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a lead's cards are answered in the workflow thread"`
