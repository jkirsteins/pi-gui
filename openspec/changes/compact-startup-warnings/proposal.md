## Why

Startup problems show as a red box above the conversation in every view. The box has no height limit and cannot be closed. One user had 224 missing saved worktree folders, and the box filled most of the window in every thread. A startup problem concerns the whole app, so it should not take over each thread.

## What Changes

- **BREAKING** The red startup box above the main pane is removed. No view shows it any more.
- The sidebar gets one warning entry next to Scheduled, Backlog and Settings. It shows the number of startup problems, for example "224 startup problems". It shows only when there is at least one startup problem.
- While the sidebar is collapsed and there are startup problems, the sidebar toggle button shows a small warning dot.
- Clicking the entry opens a dialog with the full list, one problem per line. The list scrolls inside the dialog, and the dialog stays inside the window. Keyboard users can reach the list with Tab and scroll it with the keyboard (for example End). Tab and Shift+Tab move focus between the list and the Close button. Close and Escape close the dialog.
- Problems that name a saved folder are grouped together under the heading "Saved projects not found", one full path per line, with the heading first. Every other startup problem is listed by its own message, outside that group and before it.
- Problems that stop startup early (for example an unreadable `ui-state.json`) show in the same place.

Not in this change: which problems startup detects, and the removed-worktree cleanup in pull request #201 (change `single-worktree-removal-path`).

## Capabilities

### New Capabilities

- `startup-problems`: the sidebar entry with the problem count, the dot on the collapsed sidebar toggle, the dialog with the grouped and scrollable list, and no startup box in the main pane.

### Modified Capabilities

None. The `ui-state-persistence` scenario that "shows a startup diagnostic" keeps its text; only its test moves to the new list.

## Impact

- `apps/desktop/src/app/App.tsx`: the box and the `main--with-startup-diagnostics` class go.
- `apps/desktop/src/features/threads/sidebar.tsx`: the new entry.
- `apps/desktop/src/features/threads/sidebar-toggle-button.tsx`: the dot.
- A new dialog component under `apps/desktop/src/features/startup-problems/`.
- `apps/desktop/src/styles/main.css` and `sidebar.css`: old box rules go, new entry and list rules come.
- `apps/desktop/src/i18n/messages/en.ts`: new copy.
- Core tests that read the `startup-diagnostics` box move to the new list.
- Main process, contracts and detection: no change.
