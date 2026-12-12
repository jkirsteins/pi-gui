# Proposal

## Why

Some renderer actions still call Electron's main process through the old `updateSnapshot` path. They give no feedback while main is slow. A second click sends a second request. A failure only goes to `console.error` or to the shared error banner. TASK-204.2 built a shared action helper for this, and TASK-204.6 and TASK-204.7 move the composer and the settings screens onto it. This change (backlog TASK-204.8, epic TASK-281) moves every remaining call site.

## What Changes

- Model and thinking-level changes of the open thread use the helper, from the composer footer picker, from `/model` and `/thinking`, and from the command palette. The picker badge is busy and disabled while its change is pending. Progress shows next to the picker. Errors show in the alert area under the composer. While a model, thinking, `/login` or `/logout` change is pending, its slash options are disabled, and a pick or Enter on one changes nothing: the draft stays as typed and main gets no second request.
- An immediate slash command sent with Enter uses the send action key of TASK-204.6 (`composerSendKey`), so the send action's rules apply to it.
- `/login` and `/logout` use the helper in the thread composer and on the New thread screen. Each shows progress next to that composer's model picker, its error under that composer, and runs once per composer.
- Enabling an extension from an `@` mention uses the helper. This change promises no new placement for its progress or error.
- Scheduled tasks: Pause, Resume and Delete show progress and errors on the task row and run once. "Create with pi" shows progress next to the Create button and its error under the view header. Saving in the editor disables Save while pending, shows its error inside the editor, and closes the editor only on success. While a save is pending, the editor stays open: Cancel, Close and Open chat are disabled, Escape or a click outside does not close it, and no other editor replaces it.
- Answers to question cards, text prompts and sidebar quick answers run once while pending. The card, prompt or group is busy, its buttons are disabled, and a failure shows inside the card or prompt, or directly after the group.
- "Add folder..." in the New thread project picker and on the no-projects screen shares the sidebar's "Opening folder..." action, so they run once together. The no-projects button is disabled and busy while pending and shows its error after it. The command palette's open-folder command calls the same function as the project picker.
- With main slowed, a double submit on the New thread screen still starts exactly one thread.
- The `updateSnapshot` props and parameters that become unused are removed, so no renderer file outside `desktop-app-state.ts`, the composer hook (TASK-204.6) and the settings surfaces (TASK-204.7) refers to `updateSnapshot`.
- Known bypasses, out of scope and named in the PR for TASK-204.9: the workflow board's "Approve N designs" button, sidebar drag reorder, the tree and fork dialogs, and OS calls (window maximize, open external, reveal in Finder). They call main directly and never used `updateSnapshot`.
- Not in this change: the composer hook and the settings surfaces (sibling tasks), the shared `lastError` banner (TASK-204.9), visible progress text next to the spinner (TASK-204.11), the general static check (TASK-204.9), and any change to main, preload or the session driver.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `action-feedback`: adds requirements for the remaining renderer actions: model and thinking changes, slash commands and mentions, scheduled tasks, question answers, add folder, and a held new-thread start.

## Impact

- Renderer: `apps/desktop/src/app/actions/action-keys.ts`, `apps/desktop/src/app/App.tsx`, `apps/desktop/src/app/use-desktop-commands.ts`, `apps/desktop/src/features/conversation/hooks/use-slash-menu.tsx`, `composer-panel.tsx`, `model-selector.tsx`, `apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx`, `new-thread-view.tsx`, `project-picker-menu.tsx`, `sidebar.tsx`, `hooks/use-workspace-menu.tsx`, `apps/desktop/src/features/scheduled-tasks/scheduled-tasks-view.tsx`, `scheduled-task-editor.tsx`, `apps/desktop/src/features/extensions/question-card.tsx`, `extension-session-ui.tsx`.
- Tests: new `apps/desktop/tests/core/remaining-responsive-actions.spec.ts`.
- Depends on TASK-204.6 (`migrate-composer-actions`): it adds `composerSendKey` and the alert area under the composer. Build starts after it is merged into `jk`.
- No change to main, preload, IPC contracts or the session driver.
