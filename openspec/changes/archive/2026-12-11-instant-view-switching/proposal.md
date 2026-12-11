## Why

Today the app changes its view (Settings, Skills, Extensions, Scheduled, back to threads) only after Electron's main process answers the request. When main is busy, a click on one of these views seems to do nothing, and the app feels frozen. This is backlog task TASK-204.3, part of the epic TASK-281 (pi-gui stays responsive).

## What Changes

- A view switch shows the new view at once. The renderer tells main afterwards, through the shared action helper from TASK-204.2.
- While a view switch waits for main, a state from main that still has the old view does not change the view on screen.
- When the user switches several times quickly, the screen shows the last view at once, and main ends on that view too. A second click on the view that the newest pending switch already asks for sends nothing.
- When main has already moved on to a newer view by itself (for example after an archive or a new thread), main's newer view wins once the switch settles.
- When main rejects the newest view switch, the screen goes back to the view main has for this window, and an alert with main's message shows at the top of the window. It stays until the user dismisses it or switches view again. A failure of an older switch that a newer one has replaced shows nothing.
- Each window keeps its own view. A restart restores the last view, as today.
- The shared action helper gets a "latest wins" mode: a new start with the same key replaces the pending one instead of being skipped. Only the newest start reports its result.
- The same instant path also covers the other renderer view switches that go through the same helper: the New thread screen and the Backlog view.
- Main does not change. It still stores the view per window and uses it for read marks, dialogs and persistence.

## Capabilities

### New Capabilities

- `view-switching`: how the app switches its view at once, keeps it against older states from main, ends on the newest view, reports a failed switch, and keeps the view per window and across a restart.

### Modified Capabilities

None. The "latest wins" mode is an internal option of the action helper. The `action-feedback` rule that a pending action runs once still holds: a second click on the same pending view sends nothing.

## Impact

- Renderer: `apps/desktop/src/app/App.tsx` (open settings, the `setActiveView` helper, try skill, both layouts show the view-switch alert), `apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx` (open the New thread screen), `apps/desktop/src/app/actions/` (tracker "replace" option, runner option, view-switch helper, view patch, key).
- Callers that already use App's `setActiveView` helper change with it: the sidebar Scheduled item, the command palette and shortcuts (`use-desktop-commands.ts`), the Settings and Skills and extensions pages (`secondary-surfaces.tsx`), and the Backlog view (`use-backlog-integration.tsx`).
- Main, preload and IPC contracts: no change.
- Tests: new unit spec `apps/desktop/tests/unit/view-switch.spec.ts`, new core spec `apps/desktop/tests/core/instant-view-switching.spec.ts`, one new test in `apps/desktop/tests/core/multi-window.spec.ts`.
