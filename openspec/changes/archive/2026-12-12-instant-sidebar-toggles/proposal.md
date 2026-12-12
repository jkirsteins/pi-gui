## Why

When Electron's main process is busy, the primary sidebar, the folder groups in the sidebar and the thread grouping switch do not react to a click. They change only when main answers the request. The app then feels frozen. This is backlog task TASK-204.5, part of the epic TASK-281 (pi-gui stays responsive).

## What Changes

- Hiding or showing the primary sidebar changes the screen at once. This covers the toggle button, the shortcut, the narrow-window drawer and opening the sidebar so a rename field can show. The renderer tells main afterwards.
- Folding or unfolding a folder group in the sidebar changes the screen at once.
- Every press of these toggles applies at once, also while an earlier press waits for main. Main ends on the newest value. An answer to an older press and a state that main pushes meanwhile do not flip the toggle back.
- When main rejects the newest press, the toggle goes back to main's value and shows the error. A folder error shows directly under the folder row. A sidebar error shows at the top of the window, in every view, where view switch errors already show.
- The thread grouping switch shows the new grouping at once. It keeps its pending indicator and stays disabled while it waits, as pin does. When it fails, the old grouping shows again with the error under the Threads section header.
- The side panel already changes at once and saves afterwards. This change adds a test that proves it with main held. Its code does not change.
- The values still survive a restart, as today. Main and its persistence do not change.

## Capabilities

### New Capabilities

- `layout-toggles`: how the sidebar, folder group and side panel toggles change at once, end on the newest press, keep their value against older states from main, report a failure and survive a restart.

### Modified Capabilities

- `action-feedback`: the requirement "Sidebar controls give feedback on the control" makes the thread grouping an optimistic action, so the existing rules for optimistic actions (a newer state does not undo it; it settles to main's value or goes back on failure) apply to it. Its grouping scenario now checks that the new grouping shows while main is held, and it gains a failure scenario.

## Impact

- Renderer: `apps/desktop/src/app/use-desktop-commands.ts` (sidebar toggle), `apps/desktop/src/features/threads/hooks/use-thread-actions.ts` (open the sidebar for a rename), `apps/desktop/src/features/threads/sidebar.tsx` (folder fold, grouping, folder error), `apps/desktop/src/app/App.tsx` (pass `runStateAction`, window alert), `apps/desktop/src/features/threads/chat-header-actions.tsx` (the header no longer shows the sidebar error), `apps/desktop/src/app/actions/` (new request builders, patches, key, window alert).
- Main, preload, IPC contracts and persistence: no change.
- Tests: new unit spec `apps/desktop/tests/unit/layout-toggles.spec.ts`, new core spec `apps/desktop/tests/core/instant-layout-toggles.spec.ts`, two tests in `apps/desktop/tests/core/responsive-actions.spec.ts` (one changed, one new), and the existing show-sidebar failure test moves its check to the window alert.
