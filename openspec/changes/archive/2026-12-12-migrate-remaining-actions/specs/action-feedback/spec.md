# Spec Delta

## ADDED Requirements

### Requirement: The remaining renderer actions use the shared action lifecycle

Every renderer request to main that a user starts SHALL use the shared action lifecycle. No renderer file SHALL use `updateSnapshot` except the module that defines it, the composer hook and the settings surfaces.

#### Scenario: Every remaining call to main goes through the action runner

- **WHEN** the renderer sources under `apps/desktop/src` are read, and the slash menu hook, the new-thread controller, the scheduled tasks view, `App.tsx`, the app actions hook, the desktop commands hook and the sidebar are parsed
- **THEN** no file except `desktop-app-state.ts`, `use-session-composer.tsx` and `secondary-surfaces.tsx` contains `updateSnapshot`
- **AND** in the parsed files, every call of `submitComposer`, `updateComposerDraft`, `setSessionModel`, `setSessionThinkingLevel`, `loginProvider`, `logoutProvider`, `setExtensionEnabled`, `startThread`, `updateScheduledTask`, `deleteScheduledTask`, `createScheduledTask`, `beginScheduledTaskInterview`, `respondToHostUiRequest` and `pickWorkspace` sits inside a request passed to the action runner
- **AND** each of these methods is found in each file the check expects it in
- **AND** the request that wraps the slash menu's `submitComposer` call has a `key` made by `composerSendKey`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/remaining-action-calls.spec.ts -g "every remaining call to main goes through the action runner"`

### Requirement: A new-thread start runs once while main is slow

While a start of the New thread surface is pending, a second click on Start thread or a second Enter in the prompt SHALL NOT reach main.

#### Scenario: A held start shows its progress and a second submit calls main once

- **WHEN** main's start-thread handler is held, the user types a prompt on the New thread surface, clicks Start thread, and then presses Enter in the prompt
- **THEN** while held, the button named "Starting thread..." is disabled and has `aria-busy="true"`, and main's start-thread handler has been called exactly once
- **AND** after release the conversation composer is visible, exactly one new thread exists, and main's start-thread handler has still been called exactly once
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remaining-responsive-actions.spec.ts -g "a held start shows its progress and a second submit calls main once"`

### Requirement: Model and thinking changes give feedback at the model picker

A model change ("Changing model...") or thinking change ("Changing thinking level...") of the open thread SHALL be one action per thread from the footer picker, `/model`, `/thinking` and the palette. While it is pending, its badge SHALL be disabled and busy, and the composer SHALL show the pending indicator. Its error SHALL show under the composer. An immediate slash command SHALL use its thread's send action key.

#### Scenario: A held model change runs once across the picker and /model, and a failed thinking change shows its error under the composer

- **WHEN** main's set-model handler is held, the user picks GPT-4o in the composer's footer model picker, then types "/model" and presses Enter on the highlighted slash option, and the handler is released; then main's thinking-level handler is held and set to fail with "forced thinking failure", the user types "/thinking" and picks a level other than the current one, and the handler is released
- **THEN** while the model change is held, the badge "openai:gpt-5" is disabled with `aria-busy="true"`, the composer shows a status whose name starts with "Changing model", and main's set-model handler has been called exactly once
- **AND** while it is held the GPT-4o option in the "/model" slash options is disabled, and after Enter the composer still shows "/model" and main's set-model handler has still been called exactly once
- **AND** after its release the badge shows "openai:gpt-4o" and main's set-model handler has still been called exactly once
- **AND** after the failing release the thinking badge still shows the old level, and the alert area under the composer shows an alert containing "forced thinking failure"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remaining-responsive-actions.spec.ts -g "a held model change runs once across the picker and /model, and a failed thinking change shows its error under the composer"`

### Requirement: Sign-in and sign-out from the composer give feedback at the model picker

`/login` ("Signing in...") and `/logout` ("Signing out...") SHALL be one action per composer, in a thread's composer and on the New thread surface. While one is pending, a second `/login` or `/logout` pick in the same composer SHALL NOT reach main. The composer SHALL show the pending indicator next to its model picker and the error in the alert area under the composer.

#### Scenario: Held sign-in and sign-out show progress next to the model picker, run once, and show their errors under their composer

- **WHEN** in a thread's composer main's login handler is held and set to fail with "forced login failure", the user types "/login" and picks Anthropic, then types "/login" again and presses Enter on the highlighted slash option, and the handler is released; then on the New thread surface main's logout handler is held and set to fail with "forced logout failure", the user types "/logout" and picks OpenAI, and the handler is released
- **THEN** while the login is held, the thread composer's model picker area shows a status whose name starts with "Signing in", and main's login handler has been called exactly once
- **AND** while it is held the OpenAI Codex option in the second "/login" slash options is disabled, and after Enter the composer still shows "/login" and main's login handler has still been called exactly once
- **AND** after its release the alert area under the thread composer shows an alert containing "forced login failure"
- **AND** while the logout is held, the New thread surface's model picker area shows a status whose name starts with "Signing out"
- **AND** after its release the alert area under the New thread composer shows an alert containing "forced logout failure"
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remaining-responsive-actions.spec.ts -g "held sign-in and sign-out show progress next to the model picker, run once, and show their errors under their composer"`

### Requirement: Scheduled task actions give feedback on the task row

Pause ("Pausing..."), Resume ("Resuming...") and Delete ("Deleting...") SHALL mark the task's row busy, show the pending indicator in the row, disable the pending action's menu item, and show their error directly under the row. "Create with pi" ("Starting interview...") SHALL show its indicator next to the Create button and its error under the view header.

#### Scenario: A held pause shows progress on the row and runs once, and failed delete and Create with pi show their errors where they started

- **WHEN** a scheduled task is active, main's update handler is held, the user chooses Pause in the task's row menu and then opens the row menu again, and the handler is released; then main's update handler is held again, the user chooses Resume, and the handler is released; then main's delete handler is held and set to fail with "forced delete failure", the user chooses Delete in the row menu, and the handler is released; then main's interview handler is held and set to fail with "forced interview failure", the user chooses "Create with pi" in the Create menu and opens the Create menu again, and the handler is released
- **THEN** while the pause is held the row has `aria-busy="true"` and shows a status whose name starts with "Pausing", the reopened menu's Pause item is disabled, and main's update handler has been called exactly once
- **AND** after its release the row shows "Paused"
- **AND** while the resume is held the row shows a status whose name starts with "Resuming", and after its release the row no longer shows "Paused"
- **AND** after the failing release the row is still listed and an alert containing "forced delete failure" is shown directly under it
- **AND** while the interview is held the Create button has `aria-busy="true"` and is followed by a status whose name starts with "Starting interview", the reopened menu's "Create with pi" item is disabled, and main's interview handler has been called exactly once
- **AND** after its release an alert containing "forced interview failure" is shown directly under the view header
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remaining-responsive-actions.spec.ts -g "a held pause shows progress on the row and runs once, and failed delete and Create with pi show their errors where they started"`

### Requirement: Saving a scheduled task gives feedback in the editor

Saving in the editor ("Creating scheduled task..." or "Saving scheduled task...") SHALL disable the editor's Save or Create button and mark it busy while pending, show its error inside the editor, and close the editor only when the save succeeded. While the save is pending, the editor SHALL stay open: its Cancel and Close buttons SHALL be disabled, and Escape or a click outside it SHALL NOT close it.

#### Scenario: A failed save keeps the editor open with its error, and a later save closes it

- **WHEN** the user fills in the scheduled task editor, main's create handler is held and set to fail with "forced save failure", the user clicks Create, then presses Escape and clicks outside the editor, and the handler is released; then the hook is cleared and the user clicks Create again
- **THEN** while held the Create button is disabled with `aria-busy="true"` and the editor shows a status whose name starts with "Creating scheduled task"
- **AND** while held the Cancel and Close buttons are disabled, and after Escape and the click outside the editor it is still open with the typed title
- **AND** after the failing release the editor is still open and shows an alert containing "forced save failure"
- **AND** after the second click the editor is closed and the task's row is listed
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remaining-responsive-actions.spec.ts -g "a failed save keeps the editor open with its error, and a later save closes it"`

### Requirement: Answers to a question give feedback where the question is shown

Answering a question ("Answering...") from the question card, the text prompt or the sidebar quick answer SHALL run once while pending. While it is pending, the card, prompt or quick-answer group SHALL have `aria-busy="true"`, its buttons SHALL be disabled, and it SHALL show the pending indicator. A failure SHALL show inside the card or prompt, or directly after the quick-answer group.

#### Scenario: Held answers to a question card and a text prompt run once and failures show inside them

- **WHEN** the open thread shows a question card with the options "Alpha" and "Beta", main's answer handler is held and set to fail with "forced answer failure", the user double-clicks "Alpha", and the handler is released; then the hook is cleared and the user clicks "Beta"; then the thread shows a text prompt, main's answer handler is held and set to fail with "forced prompt failure", the user double-clicks Submit, and the handler is released
- **THEN** while the card's answer is held the card has `aria-busy="true"`, its "Alpha" and "Beta" buttons are disabled, it shows a status whose name starts with "Answering", and main's answer handler has been called exactly once
- **AND** after the failing release the card is still shown with an alert containing "forced answer failure" inside it
- **AND** after the click on "Beta" the card is gone
- **AND** while the prompt's answer is held the prompt has `aria-busy="true"`, its Submit and Cancel buttons are disabled, it shows a status whose name starts with "Answering", and main's answer handler has been called exactly once since the hook was set again
- **AND** after the failing release the prompt is still shown with an alert containing "forced prompt failure" inside it
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remaining-responsive-actions.spec.ts -g "held answers to a question card and a text prompt run once and failures show inside them"`

#### Scenario: A held quick answer runs once and a failure shows under its group

- **WHEN** quick answers are on, a thread has a marked select question with the options "Yes" and "No", the user opens the New thread screen, main's answer handler is held and set to fail with "forced quick answer failure", the user double-clicks "Yes" in the thread's quick-answer group in the sidebar, and the handler is released
- **THEN** while held the group has `aria-busy="true"`, its "Yes" and "No" buttons are disabled, it shows a status whose name starts with "Answering", and main's answer handler has been called exactly once
- **AND** after release the group is still shown and an alert containing "forced quick answer failure" is shown directly after it
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remaining-responsive-actions.spec.ts -g "a held quick answer runs once and a failure shows under its group"`

### Requirement: Add folder shares the open-folder action

"Add folder..." in the New thread project picker and on the no-projects screen SHALL use the same pending action as the sidebar's open-folder buttons ("Opening folder..."). While it is pending, a second start from any of them SHALL NOT reach main, and the no-projects button SHALL be disabled, busy and followed by the pending indicator. Its error SHALL show directly after it.

#### Scenario: Add folder on the no-projects screen, the project picker and the sidebar share one open-folder action

- **WHEN** the app has no folders and shows the no-projects screen, main's pick-folder handler is held and set to fail with "forced pick failure", the user double-clicks "Add folder...", and the handler is released; then the hook is cleared, the next folder dialog is stubbed to a first folder and the user clicks "Add folder..."; then main's pick-folder handler is held, the next folder dialog is stubbed to a second folder, the user chooses "Add folder..." in the New thread project picker and then clicks the sidebar's "Open folder" button, and the handler is released
- **THEN** while the failing pick is held the no-projects "Add folder..." button is disabled with `aria-busy="true"` and is followed by a status whose name starts with "Opening folder", and main's pick-folder handler has been called exactly once
- **AND** after its release an alert containing "forced pick failure" is shown directly after that button
- **AND** after the next click the first folder is listed and the New thread composer is shown
- **AND** while the last pick is held the sidebar's "Open folder" button is disabled and shows a status whose name starts with "Opening folder", and main's pick-folder handler has been called exactly once since the hook was set again
- **AND** after release the second folder is listed in the sidebar and main's pick-folder handler has still been called exactly once since the hook was set again
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/remaining-responsive-actions.spec.ts -g "add folder on the no-projects screen, the project picker and the sidebar share one open-folder action"`

### Requirement: Existing flows of the migrated actions keep working

Moving these actions to the shared lifecycle SHALL NOT change what they do once they succeed.

#### Scenario: The existing new-thread, slash-command, scheduled-task, question and folder specs still pass

- **WHEN** the existing core specs for the New thread surface, the project picker, slash commands, composer controls, model changes, scheduled tasks, sidebar quick answers, question cards, opening folders and the responsive sidebar actions run
- **THEN** they all pass
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/new-thread-composer.spec.ts apps/desktop/tests/core/new-thread-start.spec.ts apps/desktop/tests/core/new-thread-project-picker.spec.ts apps/desktop/tests/core/slash-command-attachments.spec.ts apps/desktop/tests/core/composer-controls.spec.ts apps/desktop/tests/core/model-change-keeps-draft.spec.ts apps/desktop/tests/core/scheduled-tasks.spec.ts apps/desktop/tests/core/sidebar-quick-answers.spec.ts apps/desktop/tests/core/question-cards.spec.ts apps/desktop/tests/core/open-folder.spec.ts apps/desktop/tests/core/responsive-actions.spec.ts`
