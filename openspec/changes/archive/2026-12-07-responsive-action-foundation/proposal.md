# Proposal

## Why

A click in the desktop app waits for Electron's main process before anything changes on screen. While main works (git, file writes, a busy pi runtime) the control stays enabled, shows nothing, and can be clicked again, so the app looks dead and actions can run twice. This is the foundation subtask (TASK-204.2) of TASK-204 "Keep the UI responsive": it adds the one shared way for renderer actions to show progress, avoid double runs, report failures where they happened and apply safe changes at once, plus a test hook that slows main so all later subtasks can prove their behaviour.

## What Changes

- One shared renderer action helper. Every action it runs goes idle -> pending -> succeeded or failed. While an action is pending, a second start of the same action runs nothing. A visible pending indicator (spinner with progress text) appears only when the action is still pending 150 ms after it started, so fast actions never flicker. A failure is shown inline next to the control or row it belongs to, with a way to dismiss it.
- Optimistic updates with rollback in the same helper: a pending action can show its expected result at once. A newer state from main does not undo that value while the action is pending. On failure the value goes back to what main holds and the error shows inline.
- Main tells the renderer which call failed. Today most main actions do not reject; they resolve with the app state and set its global `lastError`, and actions that change nothing resolve with an old `lastError`. Main will mark the response of the call that actually failed, so the helper reports failures exactly, not by guessing from `lastError`.
- A core e2e test hook that slows, holds or fails main's IPC handlers (one, several or all channels) and counts their calls. It lives only in the test helpers and adds no code to the app.
- The thread actions (rename, pin and unpin, archive, restore, mark as read, and opening the sidebar before a rename) and the project folder actions (rename, remove, hide icon, detect icon again, create worktree, remove worktree), the thread grouping control, the "Open folder" button in the Threads header and the "Open first folder" button of the empty folder list move to the helper. Thread rename, project rename and pin/unpin are optimistic. The others show pending only.
- The thread header shows the pending state and inline errors of actions on the open thread, so actions started from the header or a shortcut give feedback when the sidebar is hidden.
- Fix TASK-210: "Remove worktree" on an orphan worktree row now succeeds. A worktree gets its own folder row only after its project was removed from the app, and that row is the only place offering "Remove worktree". Today main looks the project up among the app's folders, does not find it, and fails with "Unknown workspace: <path>", so the action can never succeed. After the fix, removing it deletes the git worktree from disk, and its row and workspace leave the app.

## Capabilities

### New Capabilities

- `action-feedback`: how a user action that calls main shows pending, runs once, reports failure inline and applies optimistic changes, and which thread, project and sidebar actions follow it.
- `slow-main-test-hook`: the test-only control that slows, holds or fails main's IPC handlers in core e2e tests.
- `worktree-removal`: removing a pi-gui worktree from the app, including a worktree whose project is no longer in the app.

### Modified Capabilities

None. Existing thread, project and sidebar behaviour (what each action does once it succeeds) is unchanged, except that removing an orphan worktree now succeeds (new `worktree-removal` capability; there is no existing worktree spec to modify).

## Impact

- New renderer module under `apps/desktop/src/app/actions/` (action tracker, React hooks, small presentational pieces for the pending indicator and inline error).
- `apps/desktop/src/app/desktop-app-state.ts`: the hydration model gains optimistic overlays; `useDesktopAppState` returns the snapshot with pending overlays applied.
- `apps/desktop/src/features/threads/hooks/use-thread-actions.ts`, `use-workspace-menu.tsx`, `thread-actions.tsx`, `sidebar.tsx`, `chat-header-actions.tsx` and `styles/sidebar.css`: migrated calls, disabled menu items, row and header indicators, inline errors.
- `apps/desktop/contracts/desktop-state.ts`: optional `actionError` on IPC state responses.
- `apps/desktop/electron/ipc/register-desktop-ipc.ts` and `apps/desktop/electron/application/app-store.ts`: scope errors to the IPC call that caused them.
- `apps/desktop/tests/helpers/electron-app.ts`: the slow-main control. New unit and core specs.
- `apps/desktop/electron/workspace/app-store-worktree.ts` (and a small repository lookup in `apps/desktop/electron/platform/worktrees/worktree-manager.ts`): `removeWorktree` works when the worktree's project is no longer in the app (TASK-210). New test in `apps/desktop/tests/core/worktrees.spec.ts`.
- No new dependencies. The other 58 `updateSnapshot` call sites keep working unchanged until their subtasks (TASK-204.3 to 204.8) migrate them.
