# action-feedback Specification

## Purpose

Makes every user action that has to call Electron's main process give feedback at once: it shows progress when it takes time, cannot run twice by accident, reports its failure where it happened, and, where safe, shows its result before main confirms it.

In these requirements, an "action" is one user-started request to main (for example "archive this thread"). Two starts are "the same action" when they would ask main for the same change on the same thread, project or control. "Held" means a core e2e test has stopped main's handler from answering until the test releases it (see `slow-main-test-hook`).

## Requirements

### Requirement: Main reports which request failed

An action SHALL fail when main rejects its request or marks its answer with an error. Main SHALL mark the answer to a state request with an error only when that request's own work recorded one. An error from another request running at the same time, from work no request started, or left in the app state by an earlier request SHALL NOT make an action fail.

#### Scenario: An error is reported only on the request that caused it

- **WHEN** two failing requests and one succeeding request run at the same time through main's serial action queue
- **THEN** each failing request's answer carries its own error message
- **AND** the succeeding request's answer carries no error

#### Scenario: A request that changes nothing reports no failure

- **WHEN** the app state already holds an error from an earlier request and a request that changes nothing answers with that state
- **THEN** the answer carries no error, although the state still holds the old error

#### Scenario: An error outside any request is not reported on a request

- **WHEN** a timer started outside any request records an error while a request is running
- **THEN** that request's answer carries no error

### Requirement: Optimistic actions show their result at once

Thread rename, project rename, and pin and unpin SHALL change what the app shows as soon as they start. While such an action is pending, a newer state from main SHALL NOT undo the change, and the rest of the newer state SHALL still be shown.

#### Scenario: A newer state from main does not undo a pending optimistic change

- **WHEN** an optimistic title change is pending and a state with a higher revision and the old title arrives from main
- **THEN** the shown state has the new revision and still the optimistic title

#### Scenario: A pinned thread moves to Pinned at once

- **WHEN** main's pin handler is held and the user clicks the Pin button of an unpinned thread row
- **THEN** that thread is shown in the Pinned section and its Pin button is pressed and disabled while the handler is held
- **AND** after release the thread stays in Pinned and main's state has it pinned

#### Scenario: An unpinned thread leaves Pinned at once

- **WHEN** a thread is pinned, main's pin handler is held, and the user clicks that thread's Unpin button in the Pinned section
- **THEN** while the handler is held the thread is no longer shown in the Pinned section, its row's Pin button is not pressed and is disabled, and the row shows a status whose name starts with "Unpinning"
- **AND** after release the thread is still not in Pinned and main's state has it unpinned

#### Scenario: A renamed thread keeps its new title when a newer state arrives

- **WHEN** main's thread rename handler is held, the user renames a thread to "Renamed while slow", and then changes the thread grouping in the sidebar
- **THEN** the thread row shows "Renamed while slow" right after the rename is submitted
- **AND** after the grouping change is shown, the row still shows "Renamed while slow"
- **AND** after release the row and main's state both have the title "Renamed while slow"

### Requirement: Optimistic actions settle to main's value

When an optimistic action succeeds, the app SHALL show main's answer, unless a newer state from main is already shown, in the same update that drops the optimistic change. When it fails, the app SHALL show main's current value again together with the inline error.

#### Scenario: Settling an optimistic action replaces or drops its change

- **WHEN** one optimistic action succeeds with an answer that is newer than the shown state, and another fails
- **THEN** after the success the shown state is main's answer with no optimistic change left, in one update
- **AND** after the failure the shown state is the live state from main without the failed change
- **AND** an answer older than the shown state is not applied

#### Scenario: A failed pin goes back and shows the error

- **WHEN** main's pin handler is held and set to fail with "forced pin failure", the user pins a thread from its row, and the handler is released
- **THEN** the thread was shown in Pinned while held
- **AND** after release it is no longer in Pinned and an alert containing "forced pin failure" is shown directly under its row

#### Scenario: A failed thread rename restores the old title

- **WHEN** main's thread rename handler is held and set to fail with "forced rename failure", the user renames a thread, and the handler is released
- **THEN** the row showed the new title while held
- **AND** after release the row shows the old title and an alert containing "forced rename failure" directly under it

#### Scenario: A renamed project shows its new name at once and a failure restores it

- **WHEN** main's project rename handler is held, the user renames a project to "Project renamed while slow", and the handler is released; then the handler is held and set to fail with "forced project rename failure" and the user renames the project to "Never saved"
- **THEN** the folder row shows "Project renamed while slow" while held and after release
- **AND** the folder row shows "Never saved" while the failing rename is held
- **AND** after release the folder row shows "Project renamed while slow" again with an alert containing "forced project rename failure" directly under it

### Requirement: Project actions give feedback on the folder row

Project rename ("Renaming..."), hide icon ("Hiding icon...") and detect icon again ("Detecting icon...") SHALL use the shared action lifecycle and show their pending indicator and inline error on the project's folder row. Remove project and remove worktree SHALL use it too, but SHALL show no pending indicator: their folder row leaves the list at once. When one fails, the row SHALL be listed again with the error under it.

#### Scenario: Project actions show progress on the folder row

- **WHEN** for a git project with a detected icon and one more project in the app, main's handler is held and the item chosen from the folder row's menu, in this order: "Hide icon" and "Detect icon again" on the project's row; then a thread is started in the Worktree environment of the project (not held); then "Remove" on the project's row (confirming the dialog), then "Remove worktree" on the worktree's own folder row (confirming the dialog)
- **THEN** while the icon handlers are held the row shows a status whose name starts with "Hiding icon" and "Detecting icon", and after each release the status is gone and the icon is hidden, then shown again
- **AND** within 150 ms of confirming "Remove", while its handler is held, the project's row is gone, the worktree's own folder row is shown, and the sidebar has no status whose name starts with "Removing"
- **AND** within 150 ms of confirming "Remove worktree", while its handler is held, the worktree's row is gone and there is no such status
- **AND** after each release the sidebar's folder rows and the selected thread are the same as just before the release
- **AND** after the last release no alert is shown, the worktree's folder no longer exists on disk, and the app state has no workspace for it

### Requirement: Sidebar controls give feedback on the control

The thread grouping control ("Changing grouping..."), the "Open folder" button in the Threads section header and the "Open first folder" button of the empty folder list (both "Opening folder...", one shared pending action) SHALL use the shared action lifecycle, be disabled and show their pending indicator while pending, and show their inline error under the Threads section header. The grouping control SHALL be an optimistic action: it SHALL show the new grouping at once.

#### Scenario: Grouping and open folder show progress on their controls and run once

- **WHEN** main's grouping handler is held and the user picks the other grouping, and then main's pick-folder handler is held (with the next folder dialog stubbed to a new folder) and the user clicks the "Open folder" button twice
- **THEN** while held the threads are shown in the new grouping: the time sections are shown when the new grouping is Time, and no time section is shown when it is Workspace
- **AND** while held the grouping control is disabled and shows a status whose name starts with "Changing grouping"
- **AND** while held the "Open folder" button is disabled and shows a status whose name starts with "Opening folder", and main's pick-folder handler has been called exactly once
- **AND** after the releases the new grouping is shown and the new folder is listed

#### Scenario: A failed grouping change goes back and shows the error

- **WHEN** a project with one thread is shown in Time grouping, main's grouping handler is held and set to fail with "forced grouping failure", the user picks Workspace grouping, and the handler is released
- **THEN** no time section was shown while the handler was held
- **AND** after release the time sections are shown again and an alert containing "forced grouping failure" is shown directly under the Threads section header

#### Scenario: Open first folder shows progress and runs once

- **WHEN** the app has no folders, main's pick-folder handler is held, the next folder dialog is stubbed to a new folder, and the user clicks the empty list's "Open first folder" button twice
- **THEN** while held the "Open first folder" button is disabled and shows a status whose name starts with "Opening folder"
- **AND** main's pick-folder handler has been called exactly once
- **AND** after release the new folder is listed and the empty folder list is gone

### Requirement: The header gives feedback for the open thread

For actions on the open thread, the thread header's "Thread actions" button SHALL also show the pending indicator, and the error SHALL also show under the header. Opening the sidebar so a rename field can show SHALL use the shared action lifecycle, with no indicator of its own.

#### Scenario: The header shows progress and errors for the open thread

- **WHEN** the sidebar is hidden, main's pin handler is held and set to fail with "forced header pin failure", the user pins the open thread from the header's "Thread actions" menu, and the handler is released
- **THEN** while held the "Thread actions" button has `aria-busy="true"` and shows a status whose name starts with "Pinning"
- **AND** after release an alert containing "forced header pin failure" is shown under the header

#### Scenario: Renaming with the sidebar hidden opens the sidebar for the rename

- **WHEN** the sidebar is hidden and the user presses the rename shortcut (Shift+Cmd+R on macOS, Ctrl+Shift+R elsewhere) on the open thread
- **THEN** the sidebar is shown with the rename field for that thread
- **AND** submitting a new title shows it on the thread's row

### Requirement: Existing thread and project flows keep working

Moving these actions to the shared lifecycle SHALL NOT change what they do once they succeed.

#### Scenario: The existing thread, project and folder specs still pass

- **WHEN** the existing core specs for the thread menu, the project menu, archiving, worktrees, project icons and opening folders run
- **THEN** they all pass

### Requirement: A running action can end its pending state early

An action SHALL be able to end its pending state before its request to main settles. From then on its busy mark and indicator SHALL be gone, and the same action SHALL be able to start again. If the request later fails, the failure SHALL show as the action's inline error, unless a newer start of the same action is pending then. A later success SHALL change nothing.

#### Scenario: A released action frees its key and still reports a late failure

- **WHEN** an action starts and ends its pending state early, the same action is started again and succeeds, and then the first action's request answers with the error "late failure"
- **THEN** right after the early end the action's status is idle and its indicator is not shown, also after 150 ms
- **AND** the second start runs its work
- **AND** after the first request's answer the action's status is failed with "late failure"
- **AND** a second action that ends its pending state early and then succeeds stays idle

### Requirement: Composer actions use the shared action lifecycle

Every composer request to main for the open thread SHALL use the shared action lifecycle: send, stop, picking, adding and removing attachments, and editing, cancelling the edit of, deleting and steering a queued message.

#### Scenario: Every composer call to main goes through the action runner

- **WHEN** the source of the composer hook is parsed
- **THEN** it does not reference `updateSnapshot`
- **AND** every call of `cancelCurrentRun`, `submitComposer`, `pickComposerAttachments`, `addComposerAttachments`, `removeComposerAttachment`, `editQueuedComposerMessage`, `cancelQueuedComposerEdit`, `removeQueuedComposerMessage` and `steerQueuedComposerMessage` on the desktop API is made directly in the body of the `run` function of a request passed to the action runner, so it starts only when the runner starts the action
- **AND** each of these nine methods is called at least once

### Requirement: Stop gives feedback on the Stop button

Stop ("Stopping...") SHALL mark the Send/Stop button busy and show its indicator there while pending, and show its error in the alert area under the composer. A pending send SHALL never block Stop.

#### Scenario: A held stop shows progress, runs once and reports a failure while a follow-up send is pending

- **WHEN** a thread is running, main's send handler is held, main's stop handler is held and set to fail with "forced stop failure", the user sends a follow-up with Enter, clicks "Stop run", and then presses Enter in the empty composer; then the stop handler is released; then main's stop handler is held again without a failure and the user clicks "Stop run"
- **THEN** after the click and the Enter main's stop handler has been called exactly once
- **AND** while held the "Stop run" button has `aria-busy="true"` and shows a status whose name starts with "Stopping"
- **AND** after the failing release the button is still "Stop run" and an alert containing "forced stop failure" is shown in the alert area under the composer
- **AND** after the second stop is released the button is "Send message" and no status whose name starts with "Stopping" is shown

### Requirement: Attachment actions give feedback in the composer

Picking files ("Adding attachments...") SHALL mark the "Attach files" button busy, disable it, show its indicator there and run once while pending. Removing an attachment ("Removing attachment...") SHALL disable that attachment's remove button, mark it busy and run once while pending. Their errors SHALL show in the alert area under the composer.

#### Scenario: Picking and removing attachments show progress and errors in the composer

- **WHEN** main's pick handler is held and set to fail with "forced pick failure", the next file dialog is stubbed to a small PNG, and the user double-clicks "Attach files", and the handler is released; then the pick handler runs normally, the next file dialog is stubbed to a small PNG and the user clicks "Attach files"; then main's remove-attachment handler is held and set to fail with "forced remove failure", the user double-clicks that attachment's remove button, and the handler is released
- **THEN** while the failing pick is held the "Attach files" button is disabled with `aria-busy="true"` and shows a status whose name starts with "Adding attachments", and main's pick handler has been called exactly once
- **AND** after its release no attachment is shown and an alert containing "forced pick failure" is shown in the alert area under the composer
- **AND** after the second pick the attachment is shown
- **AND** while the removal is held the attachment's remove button is disabled with `aria-busy="true"`, and main's remove-attachment handler has been called exactly once
- **AND** after its release the attachment is still shown and an alert containing "forced remove failure" is shown in the alert area under the composer

### Requirement: Dropped attachments give feedback in the composer

Files dropped on the composer ("Adding attachments...") SHALL mark the "Attach files" button busy and show its indicator there while pending. A second drop while one is pending SHALL still reach main. A failure SHALL show in the alert area under the composer.

#### Scenario: Dropped attachments show progress, both drops run, and a failure shows under the composer

- **WHEN** main's add-attachments handler is held and set to fail with "forced add failure", and the user drops one PNG file on the composer and then, while that is held, a second PNG file
- **THEN** main's add-attachments handler has been called exactly twice
- **AND** while held the "Attach files" button has `aria-busy="true"` and shows a status whose name starts with "Adding attachments"
- **AND** after release no attachment is shown, no status whose name starts with "Adding attachments" is shown, and an alert containing "forced add failure" is shown in the alert area under the composer

### Requirement: Queued message actions give feedback on their row

Edit ("Editing..."), delete ("Deleting...") and steer ("Steering...") of a queued message SHALL mark that message's row busy, disable the pending action's button and show the indicator in the row, run once while pending, and show their error directly under the row. Cancelling an edit ("Cancelling edit...") SHALL do the same on the "Editing queued message" bar.

#### Scenario: Failed queued actions show progress and the error on their row

- **WHEN** a running thread has three queued follow-ups, and for each of Delete on the first, Steer on the second and Edit on the third in turn: main's handler for that action is held and set to fail with "forced delete failure", "forced steer failure" or "forced edit failure", the user double-clicks the button, and the handler is released
- **THEN** each handler has been called exactly once
- **AND** while each is held only that row has `aria-busy="true"`, its button for that action is disabled, and it shows a status whose name starts with "Deleting", "Steering" or "Editing" respectively
- **AND** after each release all three rows are still shown, no "Editing queued message" bar is shown, and an alert containing that action's failure message is shown directly under that row

#### Scenario: A failed cancel of a queued edit shows progress and the error on the editing bar

- **WHEN** a running thread has a queued follow-up, the user clicks its Edit button and the "Editing queued message" bar shows, then main's cancel-edit handler is held and set to fail with "forced cancel failure", the user double-clicks the bar's Cancel button, and the handler is released
- **THEN** main's cancel-edit handler has been called exactly once
- **AND** while held the bar has `aria-busy="true"`, its Cancel button is disabled, and it shows a status whose name starts with "Cancelling edit"
- **AND** after release the bar is still shown and an alert containing "forced cancel failure" is shown directly under the bar

### Requirement: Existing composer flows keep working

Moving the composer actions to the shared lifecycle SHALL NOT change what they do once main has taken them: drafts, attachments, annotations, queued messages, steering, stopping and question replies behave as before.

#### Scenario: The existing composer specs still pass

- **WHEN** the existing core specs for composer drafts, composer controls, attachments, image limits, shell commands, queued messages, question replies, stopping, annotations, slash-command attachments and model changes run
- **THEN** they all pass

### Requirement: The optimistic pin patch is stable across snapshots

The pin patch SHALL pick its provisional `pinnedAt` once, when the patch is created. Applying the same patch to any snapshot SHALL give the same provisional `pinnedAt`.

#### Scenario: Same pin patch on two snapshots taken at different times

- **GIVEN** a thread with no `pinnedAt`
- **WHEN** one pin patch is applied to a snapshot, the clock moves forward, and the same patch is applied to a second snapshot
- **THEN** both results have the same `pinnedAt`

### Requirement: Compact controls keep a spinner without visible text

Composer Send/Stop and Attach, attachment thumbnails, queued-message buttons, the Threads section tools and the turn-wait chip SHALL keep showing only the spinner, with the progress text as accessible name and tooltip and no visible text.

#### Scenario: A slowed grouping change shows only a spinner on the Threads section tools

- **WHEN** main's grouping handler is held and the user picks the other grouping from the "Customize Sidebar" menu
- **THEN** the Threads section tools show a status named "Changing grouping..." with a `title` of "Changing grouping...", and that status contains a visible spinner (`.action-indicator__spinner`) that is painted: a screenshot of its box differs from one taken with it hidden
- **AND** the Threads section tools contain no visible progress text element (`.action-indicator__label`)

### Requirement: The remaining renderer actions use the shared action lifecycle

Every renderer request to main that a user starts SHALL use the shared action lifecycle. No renderer file SHALL use `updateSnapshot` except the module that defines it, the composer hook and the settings surfaces.

#### Scenario: Every remaining call to main goes through the action runner

- **WHEN** the renderer sources under `apps/desktop/src` are read, and the slash menu hook, the new-thread controller, the scheduled tasks view, `App.tsx`, the app actions hook, the desktop commands hook and the sidebar are parsed
- **THEN** no file except `desktop-app-state.ts`, `use-session-composer.tsx` and `secondary-surfaces.tsx` contains `updateSnapshot`
- **AND** in the parsed files, every call of `submitComposer`, `updateComposerDraft`, `setSessionModel`, `setSessionThinkingLevel`, `loginProvider`, `logoutProvider`, `setExtensionEnabled`, `startThread`, `updateScheduledTask`, `deleteScheduledTask`, `createScheduledTask`, `beginScheduledTaskInterview`, `respondToHostUiRequest` and `pickWorkspace` sits inside a request passed to the action runner
- **AND** each of these methods is found in each file the check expects it in
- **AND** the request that wraps the slash menu's `submitComposer` call has a `key` made by `composerSendKey`

### Requirement: A new-thread start runs once while main is slow

While a start of the New thread surface is pending, a second click on Start thread or a second Enter in the prompt SHALL NOT reach main.

#### Scenario: A held start shows its progress and a second submit calls main once

- **WHEN** main's start-thread handler is held, the user types a prompt on the New thread surface, clicks Start thread, and then presses Enter in the prompt
- **THEN** while held, the button named "Starting thread..." is disabled and has `aria-busy="true"`, and main's start-thread handler has been called exactly once
- **AND** after release the conversation composer is visible, exactly one new thread exists, and main's start-thread handler has still been called exactly once

### Requirement: Sign-in and sign-out from the composer give feedback at the model picker

`/login` ("Signing in...") and `/logout` ("Signing out...") SHALL be one action per composer, in a thread's composer and on the New thread surface. While one is pending, a second `/login` or `/logout` pick in the same composer SHALL NOT reach main. The composer SHALL show the pending indicator next to its model picker and the error in the alert area under the composer.

#### Scenario: Held sign-in and sign-out show progress next to the model picker, run once, and show their errors under their composer

- **WHEN** in a thread's composer main's login handler is held and set to fail with "forced login failure", the user types "/login" and picks Anthropic, then types "/login" again and presses Enter on the highlighted slash option, and the handler is released; then on the New thread surface main's logout handler is held and set to fail with "forced logout failure", the user types "/logout" and picks OpenAI, and the handler is released
- **THEN** while the login is held, the thread composer's model picker area shows a status whose name starts with "Signing in", and main's login handler has been called exactly once
- **AND** while it is held the OpenAI Codex option in the second "/login" slash options is disabled, and after Enter the composer still shows "/login" and main's login handler has still been called exactly once
- **AND** after its release the alert area under the thread composer shows an alert containing "forced login failure"
- **AND** while the logout is held, the New thread surface's model picker area shows a status whose name starts with "Signing out"
- **AND** after its release the alert area under the New thread composer shows an alert containing "forced logout failure"

### Requirement: Saving a scheduled task gives feedback in the editor

Saving in the editor ("Creating scheduled task..." or "Saving scheduled task...") SHALL disable the editor's Save or Create button and mark it busy while pending, show its error inside the editor, and close the editor only when the save succeeded. While the save is pending, the editor SHALL stay open: its Cancel and Close buttons SHALL be disabled, and Escape or a click outside it SHALL NOT close it.

#### Scenario: A failed save keeps the editor open with its error, and a later save closes it

- **WHEN** the user fills in the scheduled task editor, main's create handler is held and set to fail with "forced save failure", the user clicks Create, then presses Escape and clicks outside the editor, and the handler is released; then the hook is cleared and the user clicks Create again
- **THEN** while held the Create button is disabled with `aria-busy="true"` and the editor shows a status whose name starts with "Creating scheduled task"
- **AND** while held the Cancel and Close buttons are disabled, and after Escape and the click outside the editor it is still open with the typed title
- **AND** after the failing release the editor is still open and shows an alert containing "forced save failure"
- **AND** after the second click the editor is closed and the task's row is listed

### Requirement: Answers to a question give feedback where the question is shown

Answering a question ("Answering...") from the question card, the text prompt or the sidebar quick answer SHALL run once while pending. While it is pending, the card, prompt or quick-answer group SHALL have `aria-busy="true"`, its buttons SHALL be disabled, and it SHALL show the pending indicator. A failure SHALL show inside the card or prompt, or directly after the quick-answer group.

#### Scenario: Held answers to a question card and a text prompt run once and failures show inside them

- **WHEN** the open thread shows a question card with the options "Alpha" and "Beta", main's answer handler is held and set to fail with "forced answer failure", the user double-clicks "Alpha", and the handler is released; then the hook is cleared and the user clicks "Beta"; then the thread shows a text prompt, main's answer handler is held and set to fail with "forced prompt failure", the user double-clicks Submit, and the handler is released
- **THEN** while the card's answer is held the card has `aria-busy="true"`, its "Alpha" and "Beta" buttons are disabled, it shows a status whose name starts with "Answering", and main's answer handler has been called exactly once
- **AND** after the failing release the card is still shown with an alert containing "forced answer failure" inside it
- **AND** after the click on "Beta" the card is gone
- **AND** while the prompt's answer is held the prompt has `aria-busy="true"`, its Submit and Cancel buttons are disabled, it shows a status whose name starts with "Answering", and main's answer handler has been called exactly once since the hook was set again
- **AND** after the failing release the prompt is still shown with an alert containing "forced prompt failure" inside it

#### Scenario: A held quick answer runs once and a failure shows under its group

- **WHEN** quick answers are on, a thread has a marked select question with the options "Yes" and "No", the user opens the New thread screen, main's answer handler is held and set to fail with "forced quick answer failure", the user double-clicks "Yes" in the thread's quick-answer group in the sidebar, and the handler is released
- **THEN** while held the group has `aria-busy="true"`, its "Yes" and "No" buttons are disabled, it shows a status whose name starts with "Answering", and main's answer handler has been called exactly once
- **AND** after release the group is still shown and an alert containing "forced quick answer failure" is shown directly after it

### Requirement: Add folder shares the open-folder action

"Add folder..." in the New thread project picker and on the no-projects screen SHALL use the same pending action as the sidebar's open-folder buttons ("Opening folder..."). While it is pending, a second start from any of them SHALL NOT reach main, and the no-projects button SHALL be disabled, busy and followed by the pending indicator. Its error SHALL show directly after it.

#### Scenario: Add folder on the no-projects screen, the project picker and the sidebar share one open-folder action

- **WHEN** the app has no folders and shows the no-projects screen, main's pick-folder handler is held and set to fail with "forced pick failure", the user double-clicks "Add folder...", and the handler is released; then the hook is cleared, the next folder dialog is stubbed to a first folder and the user clicks "Add folder..."; then main's pick-folder handler is held, the next folder dialog is stubbed to a second folder, the user chooses "Add folder..." in the New thread project picker and then clicks the sidebar's "Open folder" button, and the handler is released
- **THEN** while the failing pick is held the no-projects "Add folder..." button is disabled with `aria-busy="true"` and is followed by a status whose name starts with "Opening folder", and main's pick-folder handler has been called exactly once
- **AND** after its release an alert containing "forced pick failure" is shown directly after that button
- **AND** after the next click the first folder is listed and the New thread composer is shown
- **AND** while the last pick is held the sidebar's "Open folder" button is disabled and shows a status whose name starts with "Opening folder", and main's pick-folder handler has been called exactly once since the hook was set again
- **AND** after release the second folder is listed in the sidebar and main's pick-folder handler has still been called exactly once since the hook was set again

### Requirement: Existing flows of the migrated actions keep working

Moving these actions to the shared lifecycle SHALL NOT change what they do once they succeed.

#### Scenario: The existing new-thread, slash-command, scheduled-task, question and folder specs still pass

- **WHEN** the existing core specs for the New thread surface, the project picker, slash commands, composer controls, model changes, scheduled tasks, sidebar quick answers, question cards, opening folders and the responsive sidebar actions run
- **THEN** they all pass

### Requirement: Settings screens call main only through the action helper

Every user action in `secondary-surfaces.tsx`, the MCP Sign in, Cancel sign-in, Sign out and "Check again" buttons, the Claude Code "Check again" button, and the "Detect models" button SHALL call main through the shared action lifecycle (`runStateAction` or `runAction`). Read-only loads, automatic refreshes and event subscriptions are not user actions.

#### Scenario: Settings screens call main only through the action helper

- **WHEN** the TypeScript sources of `secondary-surfaces.tsx`, `settings-mcp-section.tsx`, `settings-custom-endpoints-section.tsx`, `use-mcp-status.ts` and `use-claude-code-status.ts` are parsed
- **THEN** none of them calls `updateSnapshot`
- **AND** every call of a method whose name is a key of `desktopIpc`, except the read-only `getNotificationPermissionStatus`, `listMcpServers`, `listCustomProviders`, `getMcpStatus` and `getClaudeCodeStatus`, is inside the `run` function of an object literal passed directly to `runStateAction` or `runAction`
- **AND** the only exception is a `refreshMcpStatus` call in `use-mcp-status.ts` inside a function passed to `useEffect`, with a mode argument whose string literals are only `"unless-recent"` or `"folder-shown"`, or inside the initializer of `refreshAfterChange` (the automatic refreshes)
- **AND** after removing parentheses, `as`, `satisfies`, `!` and type assertions, every reference to such a method is the callee of one of the calls allowed above: no computed access like `api["setThemeMode"]`, no destructuring, no alias, no `.call` or `.bind`, no passing it as a value; a `!api.method` presence check is the only other use allowed
- **AND** in `settings-mcp-section.tsx`, `refreshAfterChange` appears only as the un-renamed binding from `useMcpStatus(...)`, as the callee of a call inside `apply`, and in `apply`'s dependency list; every call of `apply` or `run` there passes an arrow function whose body is one `actions.<name>(...)` call, except `run` passing its own `change` parameter to `apply`; in `use-mcp-status.ts` it appears only as its interface member, its declaration and the returned property; and no other file under `apps/desktop/src` mentions it
- **AND** the same test feeds the check each known bypass as inline source (a wrapped computed call, an aliased method, a destructured method, `.call`, a renamed or value-passed `refreshAfterChange`, `apply` called from a click) and expects an offender for each
- **AND** each method of the in-scope list in design.md is called inside such a `run` function at least once

### Requirement: Settings actions give feedback on their control

Each settings action SHALL mark its control or row busy at once (`aria-busy="true"`) and show its pending indicator after 150 ms with a progress text in the form "Doing..." (for example "Saving model scope..."). Except for the UI preferences and the controls in "Settings that reload threads show their new value at once", a control SHALL be disabled while its action is pending, and SHALL keep showing main's value then and after a failure.

#### Scenario: A model scope change shows progress, runs once and keeps the saved value on failure

- **WHEN** main's model-scope handler is held, the user clicks "Per repo" in the "Model settings scope" control of Settings > General, and the handler is released; then the handler is held and set to fail with "forced scope failure", the user clicks "App global", and the handler is released
- **THEN** within 150 ms of the first click "Per repo" is pressed, both buttons are enabled, and the row has `aria-busy="true"`, and later it shows a status whose name starts with "Saving model scope"
- **AND** after that release "Per repo" is still pressed, and main's model-scope handler has been called exactly once
- **AND** while the failing change is held "App global" is pressed
- **AND** after that release "Per repo" is pressed and an alert containing "forced scope failure" and not containing "Error invoking remote method" is shown directly under the "Model settings scope" row

### Requirement: Settings action errors show next to their control

A failed settings action SHALL show its error, without Electron's "Error invoking remote method" prefix and with a Dismiss button, directly under the settings row or control that started it. A per-item action (on a skill, an extension, an MCP server, a provider or a custom endpoint) SHALL show its feedback on that item's row, and the same action on another item SHALL still run. A form (provider API key, custom endpoint save, MCP add server) SHALL show its error where it shows it today.

#### Scenario: A skill switch shows progress on its own row and a failure shows under that row

- **GIVEN** a workspace with the skills `alpha-skill` and `beta-skill`, both on, and the Skills page open on that workspace
- **WHEN** main's set-skill-enabled handler is held for 2 seconds, the user clicks the switch of "Alpha Skill" and then the switch of "Beta Skill", and the handler is released; then the handler is held and set to fail with "forced skill failure", the user clicks the switch of "Alpha Skill", and the handler is released
- **THEN** each switch is unchecked within 150 ms of its click and stays unchecked and enabled for the 2 seconds, and both rows have `aria-busy="true"` and show a status whose name starts with "Turning skill off"
- **AND** after that release both switches are still unchecked
- **AND** while the failing change is held the switch of "Alpha Skill" is checked
- **AND** after the failing release it is unchecked, an alert containing "forced skill failure" and not containing "Error invoking remote method" is shown directly under the row of "Alpha Skill", and no alert is shown under the row of "Beta Skill"

#### Scenario: Detecting endpoint models shows progress, runs once and shows its error in the dialog

- **WHEN** in Settings > Providers the user opens "Add endpoint" and fills the Base URL with a valid http URL, main's probe handler is held and set to fail with "forced probe failure", the user clicks the dialog's detect-models button twice, and the handler is released
- **THEN** while held the detect-models button is disabled and has `aria-busy="true"`, the dialog shows a status whose name starts with "Detecting models", and main's probe handler has been called exactly once
- **AND** after release the dialog shows an alert containing "forced probe failure" and not containing "Error invoking remote method"
- **AND** clicking that alert's Dismiss button removes it

### Requirement: UI preferences apply at once and go back on failure

Theme mode, color preset, window transparency and the in-app notification switches SHALL show the new value as soon as the user changes them. When main fails the change, the control SHALL show main's value again together with the inline error.

#### Scenario: A theme change shows at once and a failure restores the old theme

- **GIVEN** the theme mode is "System"
- **WHEN** main's theme-mode handler is held, the user picks "Dark" in the Theme choice of Settings > Appearance, and the handler is released; then the handler is held and set to fail with "forced theme failure", the user picks "Light", and the handler is released
- **THEN** while the first change is held, "Dark" is checked, the Theme radio group has `aria-busy="true"` and shows a status whose name starts with "Saving theme", and main's state still has the theme mode "system"
- **AND** after that release "Dark" is checked and main's state has the theme mode "dark"
- **AND** while the failing change is held "Light" is checked
- **AND** after that release "Dark" is checked again and an alert containing "forced theme failure" and not containing "Error invoking remote method" is shown directly under the Theme radio group
- **AND** clicking that alert's Dismiss button removes it

### Requirement: Existing settings flows keep working

Moving the settings actions to the shared lifecycle SHALL NOT change what they do once they succeed.

#### Scenario: The existing settings, skills, extensions and MCP specs still pass

- **WHEN** every existing core spec that opens the Settings, Skills or Extensions screens (through the Settings button, the settings shortcut, the Skills or Extensions palette helpers, or the surface test ids) runs in full, except that `multi-window.spec.ts`, `runtime-process.spec.ts`, `sidebar-hierarchy.spec.ts` and `turn-gate.spec.ts` run only their tests that open these screens, and `workbench-tabs.spec.ts` is left out because its only such test fails on the merge base 2f5136e1 before the screen opens
- **THEN** they all pass

### Requirement: Sidebar drag reorder uses the action helper

Dragging a pinned thread or a project folder to a new place SHALL run through the action helper. The new order SHALL show at once and SHALL stay while main is slow. A progress status "Saving order..." SHALL show in the Threads section header while main has not answered. When main fails, the old order SHALL come back and the error SHALL show as an alert under the Threads section header.

#### Scenario: A held pinned reorder moves the row at once and a failure puts the old order back

- **WHEN** threads A and B are pinned with B first, main's `reorderPinnedSessions` handler is held and set to fail with "forced reorder failure", and the user drags B below A
- **THEN** the pinned section shows A, B while main has received one reorder call and answered none
- **AND** a status named "Saving order..." is shown in the Threads section header
- **AND** the pinned section still shows A, B after a round trip to main while the handler is held
- **WHEN** the handler is released
- **THEN** the pinned section shows B, A
- **AND** an alert containing "forced reorder failure" and not "Error invoking remote method" is shown under the Threads section header

#### Scenario: A held project reorder moves the folder at once, keeps main's order, and a failure puts the old order back

- **WHEN** two empty project folders Alpha and Beta show in that order, main's `reorderWorkspaces` handler is held, and the user drags Beta onto Alpha's folder row
- **THEN** the folder rows show Beta, Alpha while main has received one reorder call and answered none
- **AND** a status named "Saving order..." is shown in the Threads section header
- **WHEN** the handler is released
- **THEN** the folder rows still show Beta, Alpha, main's `workspaceOrder` starts with Beta's id, and no "Saving order..." status is shown
- **WHEN** the handler is held again and set to fail with "forced project reorder failure", the user drags Beta back below Alpha, and the handler is released
- **THEN** the folder rows show Beta, Alpha
- **AND** an alert containing "forced project reorder failure" is shown under the Threads section header

### Requirement: Approving designs uses the action helper

The workflow board's "Approve N designs" button SHALL send each approval through the action helper. While any of them is pending, the button SHALL be disabled with `aria-busy="true"` and a status "Approving..." SHALL show next to it. A failed approval SHALL show its error under the button, in the designs panel. The panel SHALL show submitted approvals' progress and errors until they settle, also after main removed their cards and after the user leaves the thread and comes back.

#### Scenario: Held design approvals show progress at once and a failure shows under the button

- **WHEN** two designs wait for approval on the workflow board, main's `respondToHostUiRequest` handler is held and set to fail with "forced approval failure", and the user clicks "Approve 2 designs"
- **THEN** the button is disabled with `aria-busy="true"` and a status named "Approving..." is shown in the designs panel while main has answered no approval call
- **WHEN** the handler is released
- **THEN** an alert containing "forced approval failure" is shown in the designs panel
- **AND** both designs are still listed
- **WHEN** main's handler is then set to run and hold only its answer, and the user clicks "Approve 2 designs" again
- **THEN** after main has removed both design cards from its state, and while it has answered neither of these approvals, the designs panel still shows a status named "Approving..."
- **WHEN** the user opens another thread and then the workflow thread again, while main has still answered neither approval
- **THEN** the designs panel shows a status named "Approving..." again
- **WHEN** the answers are released
- **THEN** the designs panel is gone

### Requirement: An error has one owner

A thread error recorded by a state request while it runs SHALL be owned by the page that sent it; a reload starts a new page. Main SHALL set `lastErrorShownInline: true` in every reply and push to the owning page, and in no other. Errors recorded later, outside any request, or by a run failure SHALL have no owner. The composer banner SHALL NOT show `lastError` when the flag is true. No message text SHALL be compared.

#### Scenario: A failed send shows its error once, under the composer

- **WHEN** the user sends `/name` with no title in a thread
- **THEN** the text "Add a thread title after /name." is shown exactly once in the window, inside the alert area under the composer (`composer-action-errors`)
- **AND** the composer error banner is not shown
- **WHEN** the user then clicks "Attach files" and cancels the file dialog, and main has answered
- **THEN** the error still shows exactly once, in `composer-action-errors`, and the composer error banner is not shown
- **WHEN** a run failure with the message "Provider rejected the request" then arrives for that thread
- **THEN** the composer error banner shows "Provider rejected the request"
- **WHEN** the user sends `/name` with no title again, and then sends `/tree extra`, which the window refuses itself
- **THEN** the composer error banner shows "/tree does not take arguments."

#### Scenario: Another window on the same thread shows the error in its banner

- **WHEN** two windows show the same thread, main's `submitComposer` handler is set to run and hold only its answer, and the user sends `/name` with no title from the first window
- **THEN** the second window shows "Add a thread title after /name." in its composer error banner
- **AND** once the first window has received main's state push with that error, while main's answer is still held, the first window shows the error neither in a composer error banner nor in `composer-action-errors`, and it still shows the "Sending..." status
- **WHEN** the answer is released
- **THEN** the first window shows "Add a thread title after /name." in `composer-action-errors` and shows no composer error banner
- **AND** the second window still shows it in its composer error banner and has no `composer-action-errors`
- **AND** the first window hid its banner before any inline alert with that text existed, which proves the banner does not decide by text

#### Scenario: After a reload the banner shows the error the old page owned

- **WHEN** the user sends `/name` with no title, the error shows in `composer-action-errors`, and the user reloads the window
- **THEN** the composer error banner shows "Add a thread title after /name." and `composer-action-errors` is not shown
- **WHEN** main then pushes a state change that keeps the error (the thread is renamed by a session event)
- **THEN** the composer error banner still shows the error

#### Scenario: An error belongs to the window whose open request recorded it

- **WHEN** a request from window 7 records an error while it runs, a task that request started records an error after the request answered, and work outside any request records an error
- **THEN** recording the first error returns owner 7, and recording the other two returns no owner, so the window gets no `lastErrorShownInline` for them and the banner shows them like a run failure
- **AND** the request's answer carries the first error as `actionError`

### Requirement: The main flows react at once while main is slow

With every main IPC handler slowed by 2 seconds, each step of the main flows SHALL show its reaction and its pending state before main answers that step's call. "Before main answers" means the slowed handler has received a new call on that step's channel and its answer count for that channel has not changed since the step started. A thread's draft SHALL show once main has answered the switch to that thread; showing it before that answer is out of scope here (TASK-281.27).

#### Scenario: The main flows react at once and show pending states while main is slow

- **WHEN** a scripted model streams "Hello " and then waits, threads Alpha and Bravo exist, and every main IPC handler is slowed by 2 seconds
- **AND** the user types a draft in Alpha, switches to Bravo and back to Alpha, switches to Bravo and sends a message, waits for the stream, stops the run, opens Settings, picks the Dark theme, goes back, types a draft, restarts the app, slows main again, and switches threads
- **AND** after every thread switch, the walkthrough waits until main has answered the switch and the composer is no longer busy before it checks a draft or types, including before it types the message in Bravo and before any typing after the restart
- **THEN** a thread switch shows the new thread's title in the header before main answered the switch
- **AND** after main answered the switch back to Alpha and the composer is no longer busy, the composer shows Alpha's draft
- **AND** the send shows the Send button with `aria-busy="true"` and a status "Sending..." before main answered the send
- **AND** "Hello " shows in the transcript while the Stop button is shown
- **AND** the stop shows the Stop button with `aria-busy="true"` and a status "Stopping..." before main answered the stop, and the Send button comes back afterwards
- **AND** Settings shows the settings surface before main answered the view change, and the Dark choice is checked with its group busy and a status "Saving theme..." before main answered the theme change
- **AND** after the restart the composer shows the draft typed before it, the theme is Dark, and a thread switch shows the new title before main answered it

### Requirement: A late failed start shows no error on a newer New thread screen

A failed New thread start SHALL show its error only when its answer belongs to the New thread screen it was started from. When the user reopened New thread before the answer came, the newer screen SHALL show no error from that start and SHALL keep its own prompt.

#### Scenario: A start that fails after New thread was reopened shows no error on the new draft

- **WHEN** main's start handler is held and set to fail with "late start failure", the user types "old draft" on the New thread screen and clicks Start thread, then clicks New thread in the sidebar and the prompt is empty, then types "new draft", and the start handler is released
- **THEN** after main's answer has reached the window, the New thread screen shows no composer error banner
- **AND** the prompt still holds "new draft"

### Requirement: A failed action shows its error under its row or control

When an action fails, the app SHALL show the error message as an alert directly under the row or control the action belongs to, with a Dismiss button and without Electron's "Error invoking remote method" prefix. The alert SHALL stay until the user dismisses it or starts the same action again.

#### Scenario: A failed action keeps its error until dismissed or run again

- **WHEN** an action fails with the message "disk full", then that error is dismissed, then the action fails again and is started once more
- **THEN** its status is failed with "disk full" until dismissed, idle after dismissing, failed after the second failure, and pending with no error after the new start

#### Scenario: A rejected request shows only its message

- **WHEN** the request rejects with "Error invoking remote method 'pi-gui:archive-session': Error: disk full"
- **THEN** the action's error is "disk full"

#### Scenario: A forced archive failure shows the error under the thread row

- **WHEN** main's archive handler is held and set to fail with "forced archive failure", the user archives a thread from its row, and the handler is released
- **THEN** an alert containing "forced archive failure" is shown directly under that thread's row
- **AND** the alert does not contain "Error invoking remote method"
- **AND** the thread is still listed outside Archived
- **AND** clicking the alert's Dismiss button removes the alert

### Requirement: Archive and restore from the UI show their result at once

When the user archives a thread from the UI, the window SHALL at once leave it, and every thread main archives with it, out of every thread list, and SHALL move its selection where main will move it. When the user restores a thread from the UI, the window SHALL at once list it outside Archived. Neither action SHALL show a pending indicator. On failure the thread SHALL be back where it was, with the error under its row. The confirm question for an unfinished thread SHALL still come first.

#### Scenario: An archived thread leaves the sidebar at once

- **WHEN** a project has the threads "Keep me" and "Archive me", "Archive me" is the open thread, main's archive handler is held, and the user clicks the Archive button of the "Archive me" row and accepts the confirm question
- **THEN** while the handler is still held, the sidebar shows no row titled "Archive me", and the active sidebar row and the chat header title are "Keep me"
- **AND** 400 ms after the click, no element has a status whose name starts with "Archiving"
- **AND** after the handler is released, main's state gives "Archive me" an `archivedAt` time, and the opened Archived group lists a row titled "Archive me"

#### Scenario: The window's archive change follows main's rules

- **WHEN** the window's archive change is applied to four states:
  - (a) project P has the threads A, B, C and D; A is open; B was updated before A; C was updated after A and is archived; D was updated last and is waiting to be archived (`archivePending`); A is archived
  - (b) lead L started worker W, W is open, and L is archived
  - (c) the New thread screen is shown, A is the selected thread, B is another thread of the same project, and A is archived
  - (d) A is open and B is archived
- **THEN** in (a), A has `archivePending`, B is the selected thread, the active view is "threads", and the composer draft is empty
- **AND** in (b), L and W both have `archivePending`, the active view is "new-thread", the selected project is L's root project, and no thread is selected
- **AND** in (c), A has `archivePending`, B is the selected thread, and the active view is still "new-thread"
- **AND** in (d), B has `archivePending`, A is still the selected thread, and the active view is "threads"

#### Scenario: A restored thread is listed at once

- **WHEN** the threads "Restore me" and "Current" exist, "Restore me" is archived, the Archived group is open, main's restore handler is held, and the user clicks the Restore button of the "Restore me" row
- **THEN** while the handler is still held, the sidebar lists a row titled "Restore me" outside the Archived group and none inside it
- **AND** 400 ms after the click, no element has a status whose name starts with "Restoring"
- **AND** after the handler is released, main's state gives "Restore me" no `archivedAt`, and its row is still listed outside the Archived group

#### Scenario: A failed restore goes back to Archived with the error

- **WHEN** the threads "Restore me" and "Current" exist, "Restore me" is archived, the Archived group is open, main's restore handler is held and set to fail with "forced restore failure", the user clicks the Restore button of the "Restore me" row, and the handler is released
- **THEN** the Archived group lists a row titled "Restore me" and the sidebar lists none outside it
- **AND** an alert containing "forced restore failure" is shown directly under that row in the Archived group
- **AND** main's state still gives "Restore me" an `archivedAt` time

### Requirement: A slow action shows a pending indicator after 150 ms

When an action starts, its control or row SHALL be marked busy at once (`aria-busy="true"`). If it is still pending 150 ms after it started, it SHALL show a pending indicator: a spinner with a status named by the action's progress text (for example "Pinning..."). The indicator and the busy mark SHALL go away when the action settles. An action that settles within 150 ms, or shows its result at once, SHALL never show the indicator.

#### Scenario: A fast action never shows its indicator

- **WHEN** an action starts and settles 100 ms later
- **THEN** its status is pending until it settles and idle afterwards
- **AND** its indicator is never shown

#### Scenario: A slow action shows its indicator until it settles

- **WHEN** an action starts and is still pending after 150 ms, and settles 2 s after it started
- **THEN** its indicator is hidden before 150 ms, shown from 150 ms on, and hidden again once the action settles

### Requirement: A pending action runs only once

While an action is pending, starting it again SHALL run nothing: main SHALL receive no second request, whether from a double click, a menu, a row button or a keyboard shortcut. Its menu items and buttons SHALL be disabled. Model and thinking picks, and settings that show their new value at once, SHALL replace the pending change instead. Other actions, and the same action on another thread or project, SHALL still run. Once an action settles it SHALL be possible to start it again.

#### Scenario: A second start of a pending action runs nothing

- **WHEN** an action with a given identity is pending and the same action is started again, and an action with a different identity is started
- **THEN** the second start reports that it was skipped and its work function is not called
- **AND** the different action runs
- **AND** after the first action settles, the same action can be started and runs

#### Scenario: A pending project action is disabled in its menu

- **WHEN** main's detect-icon handler is held, the user chooses "Detect icon again" in a project's menu and opens that menu again
- **THEN** "Detect icon again" is disabled in the reopened menu
- **AND** after release main's detect-icon handler has been called exactly once and the item is enabled the next time the menu opens

### Requirement: Rows and the header show progress text next to the spinner

On the thread row, the folder row and the chat header, a pending indicator SHALL show its progress text as painted, `aria-hidden` text next to the spinner, without hovering. Several pending actions in one place SHALL show one spinner and the text of the one last in the place's fixed action order, not start order. Each SHALL keep a status named with its text. At every sidebar width, at least 28 px of the text SHALL show, inside the row and left of the nearby controls, without overlapping them.

#### Scenario: Two pending actions on a thread row at the narrowest sidebar show one progress text inside the row

- **WHEN** the sidebar is set to its narrowest width (200 px), main's pin and rename handlers are held, and the user clicks a thread row's Pin button, then renames that thread from its row menu, and hovers the row
- **THEN** the row has a status named "Renaming..." and a status named "Pinning..."
- **AND** the row shows exactly one spinner, which is visible and painted (a screenshot of its box differs from one taken with it hidden), and exactly one progress text, "Pinning..." (pin comes after rename in the fixed thread action order, so its text shows although the rename started later), which is painted and at least 28 px wide or as wide as the whole text
- **AND** the text's left edge is at or right of the row's left edge, its right edge is at or left of the left edge of the row's action buttons, and the thread title is more than 0 px wide

#### Scenario: A slowed project rename shows its progress text on the folder row

- **WHEN** the sidebar is set to its narrowest width (200 px), threads are grouped by workspace, main's project rename handler is held, the user renames the project from its folder row menu, and the pointer is moved off the row by hovering the window's top bar
- **THEN** the folder row shows visible text "Renaming..." inside its status, the status is named "Renaming...", and the text has `aria-hidden="true"`
- **AND** the text is painted and at least 28 px wide or as wide as the whole text
- **AND** the folder name is visible and more than 0 px wide, the row's "Run a script" and "New thread in <name>" buttons are hidden, and the text's right edge is at or left of the left edge of the row's "Workspace actions for <name>" button
- **AND** when the user hovers the row, the "New thread in <name>" button is visible, the progress text is hidden, the status named "Renaming..." still shows a visible, painted spinner, and the status's right edge is at or left of the left edge of the "New thread in <name>" button
- **AND** when the pointer is off the row again and keyboard focus enters the row's folder name button with Tab, the "New thread in <name>" button is visible and the progress text is hidden, and pressing Tab once more moves focus to the "New thread in <name>" button

#### Scenario: A slowed header pin shows its progress text next to the thread menu

- **WHEN** the sidebar is hidden, main's pin handler is held, and the user pins the open thread from the header's "Thread actions" menu
- **THEN** the header shows visible text "Pinning..." inside its status, the status is named "Pinning...", and the text has `aria-hidden="true"`
- **AND** the text is painted and at least 28 px wide or as wide as the whole text
- **AND** the text's right edge is at or left of the left edge of the "Thread actions" button

### Requirement: A model or thinking pick shows on its chip at once

A model change ("Changing model...") or thinking change ("Changing thinking level...") of the open thread SHALL be one action per thread from the footer picker, `/model`, `/thinking` and the palette. Its chip SHALL show the new value within 150 ms, marked busy while the change is pending. The chips, the slash options and the composer SHALL stay usable, and a newer pick SHALL replace a pending one. A failed change SHALL show the old value, with its error under the composer.

#### Scenario: A held model change shows at once and can be replaced, and a failed thinking change goes back

- **WHEN** main's set-model handler is held and the user picks GPT-4o in the footer model picker of a thread on "openai:gpt-5"
- **THEN** within 150 ms of the click the chip shows "openai:gpt-4o", it is enabled and has `aria-busy="true"`, and later the composer shows a status whose name starts with "Changing model"
- **AND** while it is held the user can type a message, and the Send button is enabled
- **WHEN** the user types "/model" and picks GPT-5 while the first change is held, and the handler is released
- **THEN** the chip shows "openai:gpt-5" from the second pick on, it never shows "openai:gpt-4o" again, main's set-model handler has been called exactly twice, and main's state has "gpt-5" for the thread
- **WHEN** main's thinking-level handler is held and set to fail with "forced thinking failure", the user types "/thinking" and picks another level, and the handler is released
- **THEN** within 150 ms of the pick the thinking chip shows the new level
- **AND** after release it shows the old level, and the alert area under the composer shows an alert containing "forced thinking failure"

### Requirement: Settings that reload threads show their new value at once

The controls for skills, extensions, skill commands, MCP servers, code mode, phone access, default model, default thinking level, enabled models and model scope SHALL show a new value within 150 ms and stay enabled while it is pending. A newer change SHALL replace a pending one. When the change fails, the control SHALL show main's value again together with the inline error.

#### Scenario: Every other setting shows its new value at once and goes back on failure

- **WHEN** for each of an extension switch, the skill commands switch, the code mode switch, an MCP server switch, the default model, the default thinking level, an enabled-model switch and, on macOS, the phone access switch, main's handler is held and set to fail with "forced setting failure", the user changes the control, and the handler is released
- **THEN** for each, the control shows the new value within 150 ms of the change and is enabled while the handler is held
- **AND** after release it shows the old value, and an alert containing "forced setting failure" is shown under its row

#### Scenario: An MCP switch does not flip back before its list is read again

- **WHEN** the user turns an MCP server off while main's list-servers handler is held, and main has saved the change
- **THEN** the switch is off while the list is held and after it is released, and it is never shown on in between

#### Scenario: Two quick changes to the enabled models keep both

- **GIVEN** three models are enabled
- **WHEN** main's enabled-models handler is held, the user turns off the first model and then the second, and the handler is released
- **THEN** both switches are off while held and after release, and main's enabled patterns hold only the third model

### Requirement: A thread stays out of every list while its archive runs

From the moment main starts an archive until it ends, no window and no phone SHALL list a thread that the archive has not archived yet, also when the thread's run stops, its card closes, or a phone reconnects. If the archive fails part-way, the threads it already archived SHALL stay archived, and the others SHALL be listed again in every window and on the phone, with the error where the user clicked.

#### Scenario: A thread with an open card stays gone while its archive runs

- **WHEN** two windows list the threads "Keep me" and "Alpha", "Alpha" is the open thread of the first window and its run waits on an approval card, main starts each archive call 2 s late, main's slow archive step is held, and the user clicks the Archive button of the "Alpha" row in the first window and accepts the confirm question; a watcher in each window records on every frame whether an "Alpha" row is outside the Archived group
- **THEN** in the first window the row is gone within 150 ms of the accepted question
- **AND** while the slow step is held, the second window lists no "Alpha" row
- **AND** after the step is released and main's state gives "Alpha" an `archivedAt` time, neither watcher has recorded the row again after it first left
- **AND** the opened Archived group of each window lists an "Alpha" row

#### Scenario: The phone does not list a thread whose archive runs

- **WHEN** a phone is subscribed and lists the thread "Alpha" and the thread "Worker" that "Alpha" started, main's slow archive step is held, and the desktop window calls main's archive for "Alpha" (`archiveSession`)
- **THEN** while the step is held, the phone gets a `state_change` that removes both threads
- **AND** after the phone disconnects, connects again and subscribes while the step is still held, its `state_snapshot` has neither thread
- **AND** after the step is released and "Alpha" is archived, no message to the phone has listed either thread again
- **AND** in the state that main returns from that call, both threads have an `archivedAt` time and neither is marked `archivePending`

#### Scenario: A failed archive lists the threads that are not archived again

- **WHEN** two windows and a phone list "Alpha" and the thread "Worker" that "Alpha" started, main's slow archive step is held, the archive of "Alpha" itself is set to fail with "forced archive failure", the user archives "Alpha" in the first window, and the step is released after "Alpha" has left both windows and the phone
- **THEN** both windows list "Alpha" outside the Archived group, and the phone gets a `state_change` that lists "Alpha"
- **AND** "Worker" has an `archivedAt` time, and it is not listed outside the Archived group or on the phone
- **AND** the first window shows an alert with "forced archive failure" directly under the "Alpha" row
- **AND** no thread is marked `archivePending` in main's state

### Requirement: The open thread says Stopping until its run ends

Within 100 ms of Stop, the working line of the transcript and the status in the thread header SHALL say "Stopping..." instead of "Working...", as long as the core says the thread is stopping. During that time every Stop button of the thread SHALL be disabled. The message box SHALL stay usable.

#### Scenario: A stopping thread says so at once, and a failed stop says Working again

- **WHEN** a thread is running, main's stop handler is held and set to fail with "forced stop failure", and the user clicks "Stop run"
- **THEN** `timeline-working` and `.chat-header__status` both read "Stopping..." at most 100 ms after the click, measured in the page from the click event to the change of the text
- **AND** the "Stop run" button is disabled, and after Enter in the empty message box main has got one stop request
- **AND** text typed in the message box stays there, and the button then reads "Send message" and is enabled
- **WHEN** the text is removed and the handler is released
- **THEN** both places read "Working" again, the "Stop run" button is enabled, and an alert under the composer contains "forced stop failure"
- **WHEN** main's stop handler is held again without a failure, the user clicks "Stop run", and the handler is released
- **THEN** no "Stopping..." and no `timeline-working` is shown, and the button is "Send message"

#### Scenario: The Stop button shown while a task is prepared takes one click

- **WHEN** an extension prepares a task while the thread runs, main's stop handler is held, and the user clicks the "Stop run" button next to "Preparing task"
- **THEN** that button is disabled while the stop is held, and main has got one stop request
- **AND** after the release the thread no longer runs, and the user's draft is still there

### Requirement: Archive and restore of a script run show their result at once

Archive and Restore on a script run's row SHALL move the row to or from the Archived section at once, with no pending indicator. On failure the row SHALL go back to where it was with the error under it. A run row SHALL show the error of its own failed actions under it.

#### Scenario: A held archive and restore of a run move its row at once

- **WHEN** a script run has ended, main's run archive handler is held, and the user clicks Archive on its row
- **THEN** within 150 ms the run is listed only in the Archived section, and its row has no status whose name starts with "Archiving"
- **AND** after the release it is still listed only there
- **WHEN** the handler is held again and the user clicks Restore on the row
- **THEN** within 150 ms the run is listed under its project and not in the Archived section, and it stays there after the release

### Requirement: A failed list or project action puts the old row back with its error

When a mark as read, a project removal, a worktree removal, or a run archive or restore fails, the list and the selection SHALL show what they showed before the click, with the error under the row it was started on.

#### Scenario: Failed list and project actions restore the row and show the error

- **WHEN** the app has two projects, with a thread of the second one selected, an unread thread, an ended script run, a running script run, and the folder row of a worktree whose own project was removed
- **AND** in turn, main's handler for mark as read, run archive, remove project (the project of the selected thread) and remove worktree is held and set to fail with "forced <action> failure", the user starts the action and confirms its question if it has one, and the handler is released
- **THEN** each result shows before the release: the thread is read, the run is archived, the project's row is gone and another project is selected, the worktree's row is gone
- **AND** after each release the old row shows again as it was, with an alert containing that action's error under it
- **AND** after the failed project removal, the thread that was selected before is selected again
- **WHEN** the ended run is archived, main's run archive handler is held and set to fail with "forced restore failure", the user clicks Restore on its row, and the handler is released
- **THEN** the run is listed under its project before the release, and after it only in the Archived section, with an alert containing "forced restore failure" under it
- **WHEN** main's run stop handler is set to fail with "forced stop failure" and the user clicks Stop on the running run's row
- **THEN** the row still shows the run as running, with an alert containing "forced stop failure" under it

### Requirement: Scheduled task actions show their result on the task row

Pause, Resume and Delete SHALL show their result in the scheduled task list at once, with no pending indicator: the row shows as paused or active, or is gone. A pending action's menu item SHALL be disabled. On failure the old row SHALL show again with the error directly under it. "Create with pi" ("Starting interview...") SHALL show its indicator next to the Create button and its error under the view header.

#### Scenario: A held pause, resume and delete show their result at once, and their failures and a failed Create with pi show where they started

- **WHEN** a daily scheduled task is active, main's update handler is held, and the user chooses Pause in the task's row menu
- **THEN** within 150 ms the row shows "Paused" and no next run, it has no status whose name starts with "Pausing", its reopened menu's status item is disabled, and main's update handler has been called exactly once
- **AND** after the release the row still shows "Paused"
- **WHEN** the update handler is held again and the user chooses Resume
- **THEN** within 150 ms the row no longer shows "Paused" and has no status whose name starts with "Resuming", and after the release it shows its next run
- **WHEN** the user pauses the task again, the update handler is held and set to fail with "forced resume failure", the user chooses Resume, and the handler is released
- **THEN** the row did not show "Paused" before the release, and after it shows "Paused" again with an alert containing "forced resume failure" directly under it
- **WHEN** the user chooses Resume again with the handler working
- **THEN** the row shows its next run and no alert
- **WHEN** the update handler is held and set to fail with "forced pause failure", the user chooses Pause, and the handler is released
- **THEN** the row showed "Paused" before the release, and after it shows its next run again with an alert containing "forced pause failure" directly under it
- **WHEN** the delete handler is held and set to fail with "forced delete failure", the user chooses Delete, and the handler is released
- **THEN** the row was gone within 150 ms of the choice, and after the release it is listed again with an alert containing "forced delete failure" directly under it
- **WHEN** main's interview handler is held and set to fail with "forced interview failure", the user chooses "Create with pi" in the Create menu and opens the Create menu again, and the handler is released
- **THEN** while it is held the Create button has `aria-busy="true"` and is followed by a status whose name starts with "Starting interview", the reopened menu's "Create with pi" item is disabled, and the handler has been called exactly once
- **AND** after the release an alert containing "forced interview failure" is shown directly under the view header

### Requirement: The fork dialog closes once the fork is listed

The fork dialog's "Fork thread" button SHALL run through the action helper. Main SHALL answer as soon as it has listed the starting fork, and the dialog SHALL then close. While main has not answered, the button SHALL be disabled and show "Forking". Only when main refuses before it lists the fork SHALL the dialog stay open and show the error in its error area (`fork-modal-error`).

#### Scenario: A fork that main refuses before it starts keeps the dialog open with its error

- **WHEN** the user opens the fork dialog from an assistant message, main's `forkThread` handler is held and set to fail with "forced fork failure", and the user clicks "Fork thread"
- **THEN** the confirm button is disabled and contains "Forking" while main has received one fork call and answered none
- **WHEN** the handler is released
- **THEN** the dialog is still open, its error area contains "forced fork failure" and not "Error invoking remote method", and the confirm button is enabled
- **AND** the sidebar has no new thread and no starting thread

### Requirement: Thread row actions show progress or their result on the row

Thread rename ("Renaming..."), pin ("Pinning...") and unpin ("Unpinning...") SHALL use the shared action lifecycle and show their pending indicator and inline error on the thread's sidebar row. Archive, restore and mark as read SHALL use the shared action lifecycle and show their inline error on the thread's sidebar row, but SHALL show no pending indicator: they show their result at once.

#### Scenario: A thread marked as read shows as read at once

- **WHEN** main's mark-read handler is held and the user chooses "Mark as read" for an unread thread
- **THEN** within 150 ms the thread's row shows no unread mark, and it has no status whose name starts with "Marking as read"
- **AND** after the release the row still shows as read and main's state has the thread as read
