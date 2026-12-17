## ADDED Requirements

### Requirement: A task thread shows a pill row above the message box

When a task thread (a thread in a worktree of an OpenSpec project) is selected, the app SHALL show a pill row directly above the message box. It SHALL hold, in order: "Lead"; a pill per unarchived worker, labelled by role in the order "Designer", "Implementer", "Reviewer", "PR Babysitter"; a pill per unarchived helper, labelled with its title, oldest first. Exactly one pill SHALL be selected: the selected thread's. The row SHALL show no stage.

#### Scenario: The pills follow the task's live threads

- **WHEN** the app with the built-in lifecycle has a git project with a committed `openspec/config.yaml`, the user starts a Worktree thread with the prompt "Ship it" and it replies, then the lead starts child threads with these prompts, in this order: "Role: babysitter | Effort: low | Task: Ship it", "Role: reviewer | Effort: low | Task: Ship it", "Read the parser docs and report back.", "Role: implementer | Effort: low | Task: Ship it", "Role: designer | Effort: low | Task: Ship it"; the designer starts a child thread with the prompt "Check the spec wording and report back."; and then the lead's helper is archived with `window.piApp.archiveSession`
- **THEN** before any child exists, the "Task threads" tablist holds exactly one tab, "Lead", with `aria-selected="true"`; the tablist's bottom edge is at or above the top edge of `.composer__surface` and at most 16px above it; and its left edge is within 1px of the left edge of `.composer__surface`
- **AND** once the six children exist, the tabs read, in order, "Lead", "Designer", "Implementer", "Reviewer", "PR Babysitter", the lead's helper's title and the designer's helper's title, as `window.piApp.getState()` shows those titles; each tab's `data-session-id` is its thread's session id; and only "Lead" has `aria-selected="true"`
- **AND** at every check, the tablist's text content equals its tabs' labels joined in order, with no other text, so no stage is shown
- **AND** after the archive, the tabs read, in order, "Lead", "Designer", "Implementer", "Reviewer", "PR Babysitter" and the designer's helper's title
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:task-pills --grep "the pills follow the task's live threads"`

### Requirement: A pill shows its thread's status mark

Each pill SHALL carry in `data-indicator` the status mark that the thread's own sidebar row would show if no thread were nested under it, by the rules of `threadIndicator`. While that mark is "running", the pill SHALL draw one running spinner, an element with the class `task-pill__status--running`, in the normal running colour `--status-running`, because a pill shows only its own thread's activity.

#### Scenario: A running worker's pill shows the spinner

- **WHEN** in a task thread that has replied, the lead starts a child thread with the prompt "Role: implementer | Effort: low | Task: Ship it", the implementer's reply runs a bash command that waits until the test creates a release file, and then the test creates the file
- **THEN** while the command waits, the "Implementer" tab has `data-indicator="running"` and holds exactly one `.task-pill__status--running` element, and the "Lead" tab has `data-indicator="none"`
- **AND** while the command waits, that element's computed `border-top-color` equals the computed value of `--status-running` on the document element
- **AND** after the implementer's run ends, the "Implementer" tab has `data-indicator="none"` and holds no `.task-pill__status--running` element
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:task-pills --grep "a running worker's pill shows the spinner"`

### Requirement: Worker and helper pills show the model vendor mark

Each worker and helper pill SHALL draw the same vendor mark that a child thread's sidebar row draws (`sidebar-model-mark`): one element with `role="img"`, `data-model-mark` and the label "Claude model", "OpenAI model" or "Model", chosen from the thread's current model provider. The "Lead" pill SHALL draw no mark.

#### Scenario: Pills show each thread's vendor mark

- **WHEN** the task rig's `models.json` also defines provider `openai` with model `gpt-5` at the scripted server, a task thread has replied, the lead starts child threads with the prompts "Role: implementer | Effort: low | Task: Ship it" and "Read the parser docs and report back.", and the test switches the implementer to `openai/gpt-5` with `window.piApp.setSessionModel`
- **THEN** the "Implementer" tab holds exactly one `[role="img"]` element, labelled "OpenAI model", containing exactly one path whose `d` attribute equals the vendored OpenAI path
- **AND** the helper's tab, whose thread runs on provider `scripted-test`, holds exactly one `[role="img"]` element, labelled "Model"
- **AND** the "Lead" tab holds no `[role="img"]` element
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:task-pills --grep "pills show each thread's vendor mark"`

### Requirement: Clicking a pill shows its thread in place

Clicking a pill SHALL select its thread, so the transcript, the message box or read-only box, and the topbar title show that thread. While a worker or helper is selected, the sidebar SHALL mark the lead's row as the selected row.

#### Scenario: Clicking the Implementer pill shows the implementer

- **WHEN** in a task thread, the lead replies "Lead reply." to the prompt "Ship it", the lead starts a child thread with the prompt "Role: implementer | Effort: low | Task: Ship it" which replies "Implementer reply.", and the user clicks the "Implementer" tab
- **THEN** `window.piApp.getState().selectedSessionId` is the implementer's session id
- **AND** the transcript shows "Implementer reply." and does not show "Lead reply."
- **AND** the topbar's `[data-testid="topbar"] .chat-header__title` text is the implementer's title as `window.piApp.getState()` shows it: `sessionExtensionUiBySession["<workspace id>:<session id>"].title` when set, else the implementer's session `title`
- **AND** the "Implementer" tab has `aria-selected="true"` and every other tab has `aria-selected="false"`
- **AND** `[data-testid="composer-read-only"]` is visible
- **AND** the sidebar has exactly one `.session-row--active` element, and its `data-session-id` is the lead's session id
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:task-pills --grep "clicking the implementer pill shows the implementer"`

### Requirement: Workers and helpers are read-only

When the selected thread is a task thread other than the lead, the app SHALL replace the message box with a read-only box. The box SHALL show the read-only notice, the thread's disabled model chip, its context meter, and a "Chat with Lead" button that selects the lead. It SHALL have no text field, no send, stop or attach button, and no other enabled control that could make the thread writable.

#### Scenario: A worker and a helper are read-only, and Chat with Lead returns

- **WHEN** in a task thread that has replied, the lead starts child threads with the prompts "Role: implementer | Effort: low | Task: Ship it" and "Read the parser docs and report back.", each replies, and the user clicks the "Implementer" tab, then the helper's tab, then "Chat with Lead"
- **THEN** while the implementer is shown, and again while the helper is shown, `[data-testid="composer-read-only"]` contains the exact text "Subagents are read-only. The Lead Agent coordinates with them as necessary.", at least one `.model-selector__badge` with every `.model-selector__badge` disabled, a `.context-meter` element and a button named "Chat with Lead"
- **AND** in those two states the page has no `[data-testid="composer"]` and no `[data-testid="send"]`, the `footer.composer` element has no editable text input of any kind (no `textarea`, no `input`, no `[contenteditable="true"]`), and the page has no button named "Attach files", "Send message" or "Stop run"
- **AND** in those two states every enabled `button` inside `[data-testid="composer-read-only"]` is either the "Chat with Lead" button or a `.context-meter__ring`
- **AND** after the click on "Chat with Lead", `window.piApp.getState().selectedSessionId` is the lead's session id, the "Lead" tab has `aria-selected="true"`, `[data-testid="composer-read-only"]` is gone, and `[data-testid="composer"]` is visible and editable
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:task-pills --grep "a worker and a helper are read-only, and chat with lead returns"`

### Requirement: A worker's title cannot be renamed by the user

While a worker or helper is selected, the Thread actions menu SHALL offer no "Rename thread" item. While the lead is selected, the menu SHALL still offer it.

#### Scenario: Thread actions offer no rename for a worker

- **WHEN** in a task thread that has replied, the lead starts a child thread with the prompt "Role: implementer | Effort: low | Task: Ship it" which replies, the user clicks the "Implementer" tab and opens the menu of the topbar button named "Thread actions", closes it with Escape, clicks the "Lead" tab and opens the same menu again
- **THEN** with the implementer selected, the open menu has no item named "Rename thread"
- **AND** with the lead selected, the open menu has an item named "Rename thread"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:task-pills --grep "thread actions offer no rename for a worker"`

### Requirement: A worker's open question shows as a card above its read-only box

When a worker or helper has an open question card, the read-only box SHALL show that card above it, and the user SHALL be able to answer it there by picking an option. Answering a card is not a chat message, so the thread stays read-only.

#### Scenario: A worker's question card is answerable from its pill

- **WHEN** in a task thread that has replied, the lead starts a child thread with the prompt "Role: implementer | Effort: low | Task: Ship it" which replies, the implementer's session then opens a select question with the options "Keep" and "Drop", the test checks the pill, the user clicks the "Implementer" tab and then clicks the option "Drop" in the card
- **THEN** before the click on the tab, the "Implementer" tab has `data-indicator="waiting"`
- **AND** after the click on the tab, one `[data-question-card]` element is visible, and its bottom edge is at or above the top edge of `[data-testid="composer-read-only"]`
- **AND** after the click on "Drop", the question is answered with "Drop", the `[data-question-card]` element is gone, the "Implementer" tab has `data-indicator="none"`, and `[data-testid="composer-read-only"]` is still shown with no `[data-testid="composer"]`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:task-pills --grep "a worker's question card is answerable from its pill"`

### Requirement: A thread outside a task works as before

A thread that is not a task thread SHALL show no pill row and no read-only box, and SHALL keep its normal message box. Its child threads SHALL stay nested rows under it in the sidebar. This holds for threads in a project without OpenSpec and for Local threads in an OpenSpec project.

#### Scenario: A plain thread and its child

- **WHEN** the app opens a git project without `openspec/config.yaml` and a second git project with a committed `openspec/config.yaml`; in the first project the user starts a Local thread with the prompt "Hello" and it replies, the thread starts a child thread with the prompt "Say hello." which replies, the user expands the parent's children in the sidebar and selects the child's row, then selects the parent's row and sends "Again" with Enter; then in the second project the user starts a Local thread with the prompt "Local chat" and it replies
- **THEN** while the child is shown, while the parent is shown, and while the "Local chat" thread is shown, the page has no "Task threads" tablist and no `[data-testid="composer-read-only"]`, and `[data-testid="composer"]` is visible and editable
- **AND** the child's sidebar row has `data-parent-thread` equal to `<parent workspace id>:<parent session id>`
- **AND** the parent's transcript then shows a second reply
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:task-pills --grep "a plain thread and its child"`
