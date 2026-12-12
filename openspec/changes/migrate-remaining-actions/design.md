# Design

## Context

TASK-204.2 built the shared action helper: `runStateAction` from `useStateActionRunner` / `createStateActionRunner` in `apps/desktop/src/app/actions/use-desktop-actions.ts`, keys in `action-keys.ts`, and `ActionPendingIndicator`, `ActionErrorAlert` and `isActionBusy` in `action-feedback.tsx`. A start of a key that is already pending is skipped and never calls main. The runner never rejects. It returns `{ kind: "skipped" | "succeeded" | "failed" }`.

The old path is `updateSnapshot(setSnapshot, action)` in `apps/desktop/src/app/desktop-app-state.ts`. It has no pending state, no de-dup, and it reports a rejection only through `lastError` and `console.error`.

This change moves every remaining `updateSnapshot` call site except the two files owned by sibling tasks: `use-session-composer.tsx` (TASK-204.6) and `secondary-surfaces.tsx` (TASK-204.7).

## Assumptions checked

| Assumption | How it was checked | Result |
| --- | --- | --- |
| The call sites in scope. | `grep -rn updateSnapshot apps/desktop/src` on base `130f6226`. | `use-slash-menu.tsx` (5), `use-new-thread-controller.tsx` (3: login, logout, mention extension; start thread already migrated), `scheduled-tasks-view.tsx` (3), `App.tsx` (6), `use-desktop-commands.ts` (1), `sidebar.tsx` (1). `use-workspace-menu.tsx` takes `updateSnapshot` and `setSnapshot` and uses neither. |
| The slow-main hook can hold and fail every channel the scenarios use. | Read `wrapMainIpcChannels` in `apps/desktop/tests/helpers/electron-app.ts` (it wraps any channel registered with `ipcMain.handle`) and `register-desktop-ipc.ts`. Spike in `/tmp/spike-204-8` (outside the worktree) launched the app, held and failed `pi-gui:set-session-model`, held and failed `pi-gui:respond-to-host-ui-request`, and wrapped `update-scheduled-task`, `delete-scheduled-task`, `start-thread`, `pick-workspace` and `set-session-thinking-level`. | True. A held `setSessionModel` stayed unsettled after 500 ms, and after release it rejected with "forced model failure" after exactly 1 call. |
| A failed scheduled-task save reaches the runner as a failure, so the editor can stay open. | Spike: `createScheduledTask` with a one-time schedule in the past. Read `withError` in `app-store.ts` and `run` in `register-desktop-ipc.ts`. | True. The answer carried `actionError: "One-time tasks must be scheduled in the future."` (`run` wraps every request in `withActionErrorScope`). A rejected request also fails. |
| A double click on a question card option sends two answers today. | Spike: a test-emitted select question, answer channel held and failing, double click on an option. | True: 2 calls on base. After the failing release the card was still shown, and after clearing the hook a click answered it. The card scenario fails on base as it should. |
| `/login` and `/logout` can be tested without OAuth. | Spike 2 in `/tmp/spike-204-8` with `seedAgentDir` defaults. The hook's wrapper holds and throws before the real handler runs. | True. `/login` lists OpenAI, Anthropic, OpenAI Codex and others, and `/logout` lists OpenAI, in both the thread composer and the New thread surface. A held, failing `loginProvider` was called once, and no sign-in window opened. A failing `logoutProvider` never logs out. |
| A text prompt, a quick answer and the no-projects "Add folder..." can be held and double-clicked in a test. | Spike 2: an emitted `input` request opens the modal prompt. An emitted `select` request with `quickAnswer: true`, plus localStorage `pi-gui:sidebar-quick-answers` = `on` and its change event, shows the sidebar group on the New thread screen. A launch with no folders and `setActiveView("new-thread")` shows the no-projects screen. | True. On base, a double click calls main twice in all three, so the new checks fail today as they should. After `clearSlowMainIpc`, `readMainIpcCalls` returns the retired count until the channel is wrapped again; a new wrap starts at 0. |
| `setSessionModel`, `setSessionThinkingLevel`, `setExtensionEnabled`, `logoutProvider`, `startThread`, the scheduled-task channels and `respondToHostUiRequest` report main's errors as `actionError`. | Read `register-desktop-ipc.ts`. | True: they go through `run` or `immediate`, both wrapped in `withActionErrorScope`; `pickWorkspace` is wrapped directly. |
| `loginProvider` reports main's errors as `actionError`. | Read `register-desktop-ipc.ts` line 627. | False. It uses `runUnscopedStateAction`, so an error that main catches shows only through `lastError`, as today. A rejected login still shows inline. No main change in this task. |
| Immediate slash commands that reach main do not start an agent turn. | Read `composer-commands.ts`: immediate commands are `/tree`, `/status`, `/settings`, `/scoped-models`, `/session`, `/compact`, `/reload`; `/tree`, `/settings` and `/scoped-models` never reach main. | True. They can share Send's action without Send's early release. `/compact` stays pending while main compacts, which is correct. |
| The existing related specs pass on the base. | Ran 12 core specs on base `130f6226` (list in "Existing specs" below). | 70 of 70 tests passed in 3.5 min. None fails on base. |
| `App.tsx` has room for new code. | `wc -l` and `eslint.config.mjs` line 93. | No. `max-lines` is 1440 and the file has 1439 lines (1438 on the TASK-204.6 branch). New handler code goes into a new hook file. |
| TASK-204.6 adds `composerSendKey` and an alert area under the composer. | Read the `migrate-composer-actions` change and its branch diff (stage pr). | True: `composerSendKey(w, s)`, and in `composer-panel.tsx` a `div.composer__action-errors` (`data-testid="composer-action-errors"`) with an `ActionErrorAlert` over a list of statuses. This change adds its keys to that list. |
| TASK-204.7 key names. | Read the `migrate-settings-actions` design (stage design). | It plans `providerAuthKey(providerId)` and `extensionToggleKey(ws, path)`. This change does not use them; see Decision 3. |

## Decisions

### 1. Build on TASK-204.6

The composer's model, thinking, slash and mention errors go into the composer alert area that TASK-204.6 adds. The immediate slash command uses its `composerSendKey`. So build starts only after TASK-204.6 is merged into `jk`, and the first task merges `jk` and checks that both exist. The lead should make TASK-204.8 wait on TASK-204.6 in the epic plan.

### 2. Keys and labels

Add to `apps/desktop/src/app/actions/action-keys.ts` (`w` = workspace id, `s` = session id):

| Action | Key | Label |
| --- | --- | --- |
| Model change (footer picker, `/model`, palette) | `sessionModelKey(w, s)` -> `session-model:${w}:${s}` | `Changing model...` |
| Thinking change (footer picker, `/thinking`) | `sessionThinkingKey(w, s)` -> `session-thinking:${w}:${s}` | `Changing thinking level...` |
| Immediate slash command (Enter, thread composer) | `composerSendKey(w, s)` (TASK-204.6) | `Sending...` |
| `/login`, `/logout` | `composerAuthKey(scope)` -> `composer-auth:${scope}` | `Signing in...`, `Signing out...` |
| Enable extension from `@` mention | `mentionExtensionKey(scope)` -> `mention-extension:${scope}` | `Enabling extension...` |
| Pause, Resume | `scheduledTaskStatusKey(id)` -> `scheduled-task-status:${id}` | `Pausing...`, `Resuming...` |
| Delete | `scheduledTaskDeleteKey(id)` -> `scheduled-task-delete:${id}` | `Deleting...` |
| Editor save | `scheduledTaskSaveKey(taskId: string \| undefined)` -> `scheduled-task-save:${taskId}`, or `scheduled-task-create` when `taskId` is undefined | `Saving scheduled task...`, `Creating scheduled task...` |
| Create with pi | `SCHEDULED_TASK_INTERVIEW_KEY = "scheduled-task-interview"` | `Starting interview...` |
| Answer a question (card, text prompt, quick answer) | `hostUiResponseKey(w, s, requestId)` -> `host-ui-response:${w}:${s}:${requestId}` | `Answering...` |
| Add folder | `PICK_WORKSPACE_KEY` (exists) | `Opening folder...` |

Scopes, also in `action-keys.ts`: `threadComposerScope(w, s)` -> `${w}:${s}` and `newThreadComposerScope(w)` -> `new-thread:${w}`.

### 3. One sign-in and one mention enable per composer

`/login` and `/logout` share one key per composer, and so does enabling an extension from a mention. The spec promises only that mention enable uses the helper; its indicator and alert placement below is implementation guidance with no scenario. The composer has to find the status by a fixed key to show it. A per-provider or per-extension key would need the composer to list every provider or extension, or a new prefix lookup in the helper. A sign-in flow opens a browser or a prompt window, so one at a time per composer is the right rule anyway. The mention menu keeps its own per-extension "Enabling" label. The rejected alternative was to reuse TASK-204.7's `providerAuthKey(providerId)` and `extensionToggleKey(w, path)`: it de-dups with Settings but needs the prefix lookup and couples this branch to an unmerged one.

### 4. Where feedback shows

- Thread composer (`composer-panel.tsx`): `ModelSelector` gets two optional props, `modelBusy` and `thinkingBusy`. A busy badge is `disabled` and has `aria-busy="true"`. Right after `<ModelSelector />` in `.composer__config`, an `ActionPendingIndicator` shows the statuses of the model, thinking, auth and mention keys of this thread. The same four keys are appended to the key list of TASK-204.6's `actionErrorStatuses`, so their errors show in `composer-action-errors`.
- Slash options (`use-slash-menu.tsx`, `composer-surface.tsx`): while the action of the open option menu is pending (model, thinking, or the composer's auth key), the hook returns `slashOptionsDisabled`, the option buttons are `disabled`, and `applySlashOptionSelection` returns before it resets the menu or the draft. Enter or Tab on an option then changes nothing (review fix round 1).
- New thread surface (`new-thread-view.tsx`): right after its `<ModelSelector />`, an `ActionPendingIndicator` for the auth and mention keys of `newThreadComposerScope(workspace.id)`. Directly after `<ComposerSurface />`, when one of them failed, `<div className="composer__action-errors" data-testid="new-thread-action-errors">` with an `ActionErrorAlert` for them.
- Scheduled task row: a new `ScheduledTaskRow` component in `scheduled-tasks-view.tsx` renders the `<article>` (with `aria-busy` while its status or delete key is pending) and, directly after it, an `ActionErrorAlert` for both keys. An `ActionPendingIndicator` sits in `.scheduled-task-row__menu-wrap` before the actions button. Pause and Resume are `disabled` while the status key is pending; Delete while the delete key is pending.
- Create with pi: the Create button has `aria-busy` while the interview key is pending, an `ActionPendingIndicator` follows it inside `.scheduled-create`, the "Create with pi" item is `disabled` while pending, and an `ActionErrorAlert` follows the view's `</header>`.
- Scheduled task editor: the props `busy` and `error` are replaced by `saveKey: string`. The editor reads `useActionStatuses([saveKey])`. Save/Create is `disabled` and has `aria-busy` while pending, an `ActionPendingIndicator` sits right before it, and an `ActionErrorAlert` replaces the `<p className="scheduled-editor__error">`. Closing the editor dismisses the save key's error, so a reopened editor starts clean. While the save is pending the editor is locked: Close, Cancel and Open chat are `disabled`, `closeScheduledEditor` and `openScheduledEditor` in `use-app-actions.ts` do nothing, so Escape, a click outside and the other editor openers cannot close or replace it. A success closes the editor only if it is still the one that submitted. This keeps each save's result in the editor that started it (review fix round 1).
- Question card (`question-card.tsx`): `PendingQuestionCard` and `ModalPrompt` compute `hostUiResponseKey(card.owner.workspaceId, card.owner.sessionId, card.dialog.requestId)` and pass `statuses` to `QuestionCard` and `ExtensionDialog` (new optional prop, default `[]`). While busy: the card's `<section>` (or the dialog's `role="dialog"` element) has `aria-busy="true"`, every button in it is `disabled`, and an `ActionPendingIndicator` sits first in `.question-card__actions` (or `.extension-dialog__actions`). The `ActionErrorAlert` sits directly after `.question-card__actions`, or directly before `.extension-dialog__actions`.
- Sidebar quick answer (`QuickAnswer` in `sidebar.tsx`): the group gets `aria-busy`, its buttons are `disabled`, an `ActionPendingIndicator` follows the buttons inside `.session-row__quick-answer-options`, and an `ActionErrorAlert` follows the group.
- Add folder: the sidebar already shows this key's indicator and error under the Threads header. In addition, `ProjectPickerMenu`'s "Add folder..." item and `NewThreadNoProjects`'s "Add folder..." button read `usePendingKeys([PICK_WORKSPACE_KEY])` and are `disabled` while pending; the no-projects button also has `aria-busy` and shows `ActionPendingIndicator` and `ActionErrorAlert` for the key right after it.

### 5. Success-only follow-ups

- Immediate slash command and the thread composer's `/login` and `/logout`: `setComposerDraft(outcome.state.composerDraft)` only when the outcome is `succeeded`.
- Question card and text prompt answer: `focusComposer()` only on `succeeded`.
- Editor save: close the editor only on `succeeded`.
- Mention extension enable: the callback passed to `useMentionMenu` returns a promise that resolves on `succeeded` and rejects otherwise, so the mention is inserted only after a successful enable. `useMentionMenu` already swallows the rejection.

### 6. New hook for App's handlers

`App.tsx` is at its line limit. The six App handlers move into a new file `apps/desktop/src/app/use-app-actions.ts` with `export function useAppActions(params)`. Its params: `api`, `runStateAction`, `selectedWorkspace`, `selectedSession`, `scheduledEditor`, `setScheduledEditor`, `focusComposer`. It returns `setSessionModel(provider, modelId)`, `setSessionThinking(level)`, `respondToDialog(card, response)`, `createScheduledTaskWithPi()`, `submitScheduledTask(input)`, `closeScheduledEditor()`, `enableMentionExtension(filePath)` and `scheduledSaveKey`. Each handler returns at once when `api` (or the workspace and session it needs) is missing. App calls the hook where `enableSelectedMentionExtension` is now, before `useMentionMenu`. Removing unused `setSnapshot` and `updateSnapshot` arguments also frees lines.

### 7. The static check

`apps/desktop/tests/unit/remaining-action-calls.spec.ts` reads every `.ts` and `.tsx` file under `apps/desktop/src` and allows the text `updateSnapshot` only in `app/desktop-app-state.ts`, `features/conversation/hooks/use-session-composer.tsx` and `app/secondary-surfaces.tsx`. It then parses seven files with the TypeScript compiler API and requires that every call of a listed method (any callee that is a property access with that name) has an ancestor call whose callee is the identifier `runStateAction` or a property access named `runStateAction`. It also requires each method to be found in each file of this map:

| File (under `apps/desktop/src`) | Methods that must be found |
| --- | --- |
| `features/conversation/hooks/use-slash-menu.tsx` | `submitComposer`, `updateComposerDraft`, `setSessionModel`, `setSessionThinkingLevel`, `loginProvider`, `logoutProvider` |
| `features/threads/hooks/use-new-thread-controller.tsx` | `loginProvider`, `logoutProvider`, `setExtensionEnabled`, `startThread` |
| `features/scheduled-tasks/scheduled-tasks-view.tsx` | `updateScheduledTask`, `deleteScheduledTask` |
| `app/use-app-actions.ts` | `setSessionModel`, `setSessionThinkingLevel`, `respondToHostUiRequest`, `beginScheduledTaskInterview`, `createScheduledTask`, `updateScheduledTask`, `setExtensionEnabled` |
| `app/use-desktop-commands.ts` | `pickWorkspace` |
| `features/threads/sidebar.tsx` | `respondToHostUiRequest`, `pickWorkspace` |
| `app/App.tsx` | none (any listed call there must still sit inside the runner) |

It also requires that the object literal passed to the `runStateAction` call that wraps `submitComposer` in `use-slash-menu.tsx` has a `key` property whose value is a call of the identifier `composerSendKey`. TASK-204.6's scenarios prove what that key does.

It is a narrow check for this task. TASK-204.9 builds the general one.

### 8. The shared error banner stays

Main still sets `lastError` when it records an error, so some failures show in the old banner and in the new inline alert. TASK-204.9 decides about the banner. No existing test looks up these error texts with a strict `getByText`.

## Existing specs

Run on base `130f6226`, all passing (70 tests): `new-thread-composer`, `new-thread-start`, `new-thread-project-picker`, `slash-command-attachments`, `composer-controls`, `model-change-keeps-draft`, `scheduled-tasks`, `sidebar-quick-answers`, `question-cards`, `open-folder`, `login-prompt`, `responsive-actions`. The regression scenario leaves out `login-prompt`: it tests main's prompt window only and touches no renderer code of this change.

## Risks

- A login error that main catches shows only in the old banner, because main answers `loginProvider` without an error scope. Changing main is out of scope.
- Two `/login` picks for different providers in one composer: the second is skipped while the first is pending. This is deliberate (Decision 3).
- The held new-thread scenario passes on base too: the start was migrated earlier. It is kept because the backlog task's criterion 2 asks for proof with main slowed by the hook, and no existing test does that.
- Known bypasses stay out of scope, by the user's decision: the workflow board's "Approve N designs" (`features/workflows/workflow-board.tsx`), sidebar drag reorder, the tree and fork dialogs, and OS calls. The PR description names them for TASK-204.9.
- Merge conflicts with TASK-204.6 in `App.tsx` and `composer-panel.tsx`, and with TASK-204.7 in `action-keys.ts`. They are small and resolved by merging `jk`.
