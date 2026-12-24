# thread-intent Specification

## Purpose

TBD - created by archiving change thread-intent-tab. Update Purpose after archive.

## Requirements

### Requirement: Every thread's side panel has an Intent tab first

The side panel SHALL show an "Intent" tab first in every thread. The user cannot close it, and it is not offered in "Add tab". The first time the panel opens in a thread, it SHALL show the Intent tab, or the Workflow tab in a workflow thread. A thread whose tabs were saved SHALL keep its selected tab and gain the Intent tab. Selecting a thread SHALL NOT open the panel. Closing the selected tab when only pinned tabs are left SHALL show the Intent tab; closing another tab SHALL keep the selection.

#### Scenario: A thread with no saved layout opens on the Intent tab

- **WHEN** in the desktop app a project holds the seeded thread "Intent plain" whose first user message is "Add a **dark mode** switch to Settings." and whose reply is "On it."; the project's only model is a scripted provider that logs every request it gets; the user selects "Intent plain", then clicks "Toggle side panel", then clicks "Add tab"
- **THEN** after selecting the thread, the side panel is not shown
- **AND** after the toggle, the panel's tabs read "Intent" and "Review", in this order, and the Intent tab is selected
- **AND** there is no button named "Close Intent tab"
- **AND** the Intent tab shows the message with "dark mode" in bold and no "Not confirmed yet." note
- **AND** after "Add tab", the chooser has no button named "Intent"
- **AND** the scripted provider got no request: showing the intent called no model
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-intent.spec.ts -g "a thread with no saved layout opens on the intent tab"`

#### Scenario: A saved layout keeps its selection and gains the Intent tab

- **WHEN** the user opens the side panel of the seeded thread "Intent plain", adds Files with "Add tab", closes the Review tab, and restarts the app; then selects "Intent plain" again and clicks "Toggle side panel"; then presses Delete with focus on the Intent tab; then clicks "Close Files tab"
- **THEN** after the restart and the toggle, the panel's tabs read "Intent" and "Files", in this order, and Files is selected
- **AND** after Delete the tabs still read "Intent" and "Files"
- **AND** after "Close Files tab", the only tab reads "Intent", it is selected and shows the intent, and no chooser shows
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-intent.spec.ts -g "a saved layout keeps its selection and gains the intent tab"`

#### Scenario: Closing a tab moves to Intent only when nothing else is left

- **WHEN** a thread's tabs are Intent and Review with Review selected, and the user closes Review; a workflow thread's tabs are Intent, Workflow and Review with Review selected, and the user closes Review; the same workflow thread has Workflow selected, and the user closes Review; and the user tries to close the Intent tab
- **THEN** in the first two cases the Intent tab is selected and is the only tab left besides Workflow
- **AND** in the third case Workflow stays selected
- **AND** trying to close the Intent tab changes nothing
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workbench-state.spec.ts -g "layout rules put the intent tab first"`

### Requirement: The Intent tab shows what the thread is trying to achieve

Every thread of a lifecycle task, the lead and its workers alike, SHALL show the task's confirmed understanding, with its diagrams drawn. Before it is confirmed, they SHALL show the task's first message under the note "Not confirmed yet.". Any other thread SHALL show its own first message. A thread with no message yet SHALL show "No intent yet. It shows the first message once there is one.", not an error. No model SHALL be called to write an intent.

#### Scenario: A thread with no user message shows the empty line

- **WHEN** a project holds the seeded thread "Intent empty" that has one assistant message "Hello." and no user message; the user selects it and clicks "Toggle side panel"
- **THEN** the Intent tab reads "No intent yet. It shows the first message once there is one."
- **AND** the panel shows no error
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-intent.spec.ts -g "a thread with no user message shows the empty line"`

#### Scenario: Only a lifecycle task shows the task's intent

- **WHEN** a lifecycle task's lead L has the first message "L goal" and no confirmed understanding, and its worker W has the brief "W brief"; a thread P in an OpenSpec worktree that is not a lifecycle task has the first message "P goal", and its child PC has "PC brief"; and a thread that no longer exists is asked for
- **THEN** L and W both show "L goal" as not confirmed yet
- **AND** P shows "P goal" and PC shows "PC brief", both without the note
- **AND** the thread that does not exist shows the empty line, also after L's understanding is confirmed
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-intent.spec.ts -g "only a lifecycle task state makes a thread a task thread"`

#### Scenario: A lifecycle task shows its first message, then the confirmed understanding live, in the lead and its worker

- **WHEN** in the desktop app the user starts a worktree thread in an OpenSpec project with the message "Show what the thread wants."; the scripted model answers it by calling `set_stage` with stage "design", task name "Intent demo" and the understanding "## Understanding\n\nShow the **goal** in the side panel.\n\n```mermaid\nflowchart TD\n  A[Thread] --> B[Intent tab]\n```"; while the card "Does this capture what you want?" is open the user clicks "Toggle side panel"; then the user answers the card with "Yes, that's right" without selecting another thread; then a designer worker of the task is created and the user selects the worker's thread and opens its side panel
- **THEN** while the card is open, the Intent tab shows the note "Not confirmed yet." and "Show what the thread wants."
- **AND** after the answer, without a reselect, it shows the heading "Understanding", "goal" in bold and the drawn diagram, and no note
- **AND** in the worker's thread, the Intent tab is selected and shows the same content as the lead's
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-intent.spec.ts -g "a lifecycle task shows its first message, then the confirmed understanding live, in the lead and its worker"`

### Requirement: An open Intent tab stays current

An open Intent tab SHALL follow every change to its task's state, also when the thread's title does not change. This SHALL keep working after the user cancels a quit, until the app actually quits.

#### Scenario: An open Intent tab follows a task state change with no title change

- **WHEN** in the desktop app the user starts a worktree thread in an OpenSpec project with the message "Show what the thread wants.", the scripted model answers "Done.", and the user opens the side panel on the Intent tab; then, with the tab open, the task's state gets the understanding "## Written\n\nBy the test." while its stage and name stay the same; then the understanding is removed again
- **THEN** before the change, the tab shows the first message as not confirmed yet
- **AND** after the change, without a reselect, it shows the heading "Written", and the thread's title is the same as before
- **AND** after the removal it shows the first message as not confirmed yet again
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-intent.spec.ts -g "an open intent tab follows task state writes that change no title"`

#### Scenario: A cancelled quit does not stop the updates

- **WHEN** in the desktop app a lifecycle task's thread is running and its Intent tab is open, not confirmed yet; the user quits and answers "Cancel" in the quit prompt; then the task's state gets the understanding "## After cancel"
- **THEN** the app and the thread are still running
- **AND** the open Intent tab shows the heading "After cancel"
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/thread-intent.spec.ts -g "a cancelled quit keeps the intent following the task state file"`
