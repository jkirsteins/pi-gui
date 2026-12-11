## Why

Today the app shows a newly clicked thread or project only after Electron's main process answers the selection request. When main is busy, a click on a thread seems to do nothing, and the app feels frozen. This is backlog task TASK-204.4, part of the epic TASK-281 (pi-gui stays responsive).

## What Changes

- A thread click marks the thread's sidebar row as active and shows its title in the header at once. The renderer tells main afterwards, through the shared action helper from TASK-204.2.
- Until main's state and history for the new thread arrive, the transcript shows a "Loading history..." status. The old thread's messages are not shown under the new thread's title.
- A project click (a folder row with no threads, or "open project" in the command palette) selects the project at once in the same way.
- When the user clicks several threads quickly, the window shows the last one at once and keeps it. A state from main for an older click does not bring an older thread back. A second click on the thread of the newest pending selection sends nothing.
- A draft typed in a thread is saved to that thread when the user opens another thread or project, also when the click comes before the draft's usual save delay. Until main has the new thread selected and has answered every earlier click on another thread or project, the composer is empty, marked busy, and takes no input. This also holds when the user clicks another thread and then back to the open one. Then the composer shows the opened thread's own draft, also when main rejected those clicks. So no draft can leak into another thread.
- A thread click while a view switch (for example to Scheduled) waits for main replaces that view switch. The window shows the thread at once, and a later click on the same view shows it and sends it again.
- A failed selection goes back to main's thread and shows its error in the alert at the top of the window that view switches already use.
- Main does not change. It still owns the selection, and still uses it for drafts, notifications and last-viewed times.

## Capabilities

### New Capabilities

- `thread-selection`: how the window shows a clicked thread or project at once, shows a loading state for the history, ends on the last click, keeps drafts with their own thread, and replaces a pending view switch.

### Modified Capabilities

None. The `view-switching` rule "a click on the view of the newest pending switch sends nothing" still holds. A thread or project click now also counts as a newer switch.

## Impact

- Renderer: `apps/desktop/src/app/actions/view-switch.ts` (one navigation helper for views, threads and projects), `apps/desktop/src/app/actions/state-patches.ts` (selection patches), `apps/desktop/src/app/desktop-app-state.ts` (`selectionPending`), `apps/desktop/src/app/App.tsx` (thread click, loading state, composer busy), `apps/desktop/src/features/threads/hooks/use-workspace-menu.tsx` (project click), `apps/desktop/src/features/conversation/composer-panel.tsx` (busy while a thread loads), `apps/desktop/src/features/conversation/conversation-timeline.tsx` ("Loading history..." status), `apps/desktop/src/features/conversation/hooks/use-composer-draft-sync.ts` (saves the pending draft whenever the shown thread changes).
- No change: `apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx` already takes `switchView` (typed `SwitchView` from `view-switch.ts`) from App.
- Main, preload and IPC contracts: no change. Main's own wait for the thread's history (TASK-281.8) is out of scope.
- Tests: new core spec `apps/desktop/tests/core/instant-thread-selection.spec.ts`. The slow-main test helper in `apps/desktop/tests/helpers/electron-app.ts` gains a count of main's answers per channel. Small updates to `apps/desktop/tests/unit/view-switch.spec.ts` (new helper name), `apps/desktop/tests/core/navigation.spec.ts` and `apps/desktop/tests/production/release-zip-reopen-new-thread.spec.ts` (old loading text).
- Review record: `.pi/task/review-log.md` holds this PR's review findings. It is not product code.
