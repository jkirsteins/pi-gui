## MODIFIED Requirements

### Requirement: A lead thread asks the user nothing

A workflow lead's thread SHALL show no question card and SHALL have the waiting mark only while its own run waits for an MCP server. The workflow thread's row SHALL have the waiting mark while a lead has a card for the user. A notification for such a card SHALL name and open the workflow thread; a card that goes to the workflow lead SHALL send none. Other threads SHALL keep their own cards, mark and notifications. Opening or leaving a lead thread SHALL NOT close its cards.

#### Scenario: A lead thread shows no card and no waiting mark

- **WHEN** in the desktop app with notifications logged the workflow of TASK-1 runs and TASK-1.2 has its lead, the user selects another thread, TASK-1.2's lead gets an open confirm card "Approve design: A" and an open text prompt "Which region?", then the user selects the TASK-1.2 lead thread and selects the workflow thread again
- **THEN** the notification log has entries that contain "Approve design: A" and "Which region?" whose `sessionRef` is the workflow thread and whose title is the workflow thread's title, and no entry whose `sessionRef` is the lead
- **AND** while the lead thread is selected it shows no `[data-question-card]` and no dialog, the lead's sidebar row does not have `data-sidebar-indicator` "waiting", and the workflow thread's row has `data-sidebar-indicator` "waiting"
- **AND** after the lead thread is left, both cards are still open in the lead's pending cards
- **AND** after the user confirms the card and answers the text prompt in the workflow thread, the workflow thread's row no longer has `data-sidebar-indicator` "waiting"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a lead thread shows no card and no waiting mark"`

#### Scenario: A thread outside a workflow keeps its own cards and waiting mark

- **WHEN** an app state has a thread T that is in no workflow, with an open `select` card marked `askUser` and an open confirm card, and a workflow thread W whose lead L of TASK-1.2 has an open confirm card and an open `select` card marked `askUser`
- **THEN** the cards shown in T are exactly T's two cards, each owned by T and with no subtask label, T's sidebar entry is waiting, and the notification target of each of T's cards is T
- **AND** with the default settings the cards shown in L are none and L's sidebar entry is not waiting; the cards shown in W are exactly L's confirm card and L's `askUser` card, each owned by L and labelled TASK-1.2, and W's sidebar entry is waiting; the notification target of each of L's two cards is W
- **AND** with the project's default for `question` at "lead", W shows no card, neither of L's two cards has a notification target, and the notification target of a confirm card of L with `decisionType` `design` is W
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-cards.spec.ts -g "a thread outside a workflow keeps its own cards and waiting mark"`
