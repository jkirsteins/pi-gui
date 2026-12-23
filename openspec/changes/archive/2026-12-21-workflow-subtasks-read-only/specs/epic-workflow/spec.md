## ADDED Requirements

### Requirement: The read-only rule lives in one shared function

`readOnlyEntryOf` in `apps/desktop/contracts/task-threads.ts` SHALL say whether a thread is read-only and which thread the user chats with instead. It SHALL return the workflow thread (kind "workflow") when the thread's top thread leads a node of a workflow, whatever its status. Else it SHALL return the task lead (kind "lead") for a task thread other than its lead. Else it SHALL return undefined. The composer SHALL take its task and workflow read-only decisions from it.

#### Scenario: Each kind of thread gets its read-only entry

- **WHEN** `readOnlyEntryOf` gets a state with a workflow thread W in a primary workspace; a workflow node with status "merged" whose lead L lives in a workspace with `kind: "worktree"` and `usesOpenSpec: true`; in L's workspace an implementer I (link from L with `role: "implementer"`), a helper H (link from L with no `role`) and a helper HH of I (link from I with no `role`); a task lead T in a second workspace with `kind: "worktree"` and `usesOpenSpec: true`, in no workflow, with an implementer TI (link from T with `role: "implementer"`); and a plain thread P in the primary workspace with a child PC (link from P with no `role`)
- **THEN** for L, I, H and HH it returns `{ kind: "workflow", thread: W }`
- **AND** for TI it returns `{ kind: "lead", thread: T }`
- **AND** for W, T, P and PC it returns undefined
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts -g "each kind of thread gets its read-only entry"`

### Requirement: Workflow subtasks are read-only

When a workflow subtask lead, or one of its workers or helpers, is selected, the app SHALL show the read-only box instead of the message box. The box SHALL show the workflow notice, the disabled model chip, the context meter and a "Chat with Workflow" button that selects the workflow thread. It SHALL have no "Chat with Lead" button and no control that could send or unlock. This overrides Chat with Lead from `task-thread-pills` for these threads.

#### Scenario: A subtask lead and its worker are read-only, and Chat with Workflow returns

- **WHEN** in the desktop app the workflow of TASK-1 runs and TASK-1.2 has its lead, the lead starts a child thread with the prompt "Role: implementer | Effort: low | Task: Second", the user expands the workflow in the sidebar and clicks the lead's row, then clicks "Chat with Workflow", then clicks the lead's row again, then clicks the "Implementer" tab, then clicks "Chat with Workflow"
- **THEN** while the lead is shown, and again while the implementer is shown, `[data-testid="composer-read-only"]` holds exactly one `.composer__read-only-notice` element, whose whole text is "Workflow subtasks are read-only. The Workflow Agent coordinates with them as necessary.", and it holds at least one `.model-selector__badge` with every `.model-selector__badge` disabled, a `.context-meter` element and a button named "Chat with Workflow"
- **AND** in those two states the "Task threads" tablist holds the tabs "Lead" and "Implementer", the page has no button named "Chat with Lead", no `[data-testid="composer"]` and no `[data-testid="send"]`, the `footer.composer` element has no `textarea`, no `input` and no element with a `contenteditable` attribute whose value is not "false", and the page has no button named "Attach files", "Send message" or "Stop run"
- **AND** in those two states every enabled `button` inside `[data-testid="composer-read-only"]` is either the "Chat with Workflow" button or a `.context-meter__ring`
- **AND** after each of the two clicks on "Chat with Workflow", `window.piApp.getState().selectedSessionId` is the workflow thread's session id, `[data-testid="composer-read-only"]` is gone, and `[data-testid="composer"]` is visible and editable
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a subtask lead and its worker are read-only, and chat with workflow returns"`

## MODIFIED Requirements

### Requirement: A lead thread asks the user nothing

A workflow lead's thread SHALL show no card and SHALL NOT have the waiting mark. The workflow thread's row SHALL have the waiting mark while one of its leads has a card for the user. A desktop notification for a lead's card SHALL name and open the workflow thread, and a lead's `ask_user` question SHALL send none. A thread that is not a workflow lead SHALL keep its own cards, waiting mark and notifications. Opening a lead thread or leaving it SHALL NOT answer or close the lead's cards.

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
- **AND** the cards shown in L are none and L's sidebar entry is not waiting; the cards shown in W are exactly L's confirm card, owned by L and labelled TASK-1.2, and W's sidebar entry is waiting; the notification target of L's confirm card is W, and L's `askUser` card has no notification target
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-cards.spec.ts -g "a thread outside a workflow keeps its own cards and waiting mark"`
