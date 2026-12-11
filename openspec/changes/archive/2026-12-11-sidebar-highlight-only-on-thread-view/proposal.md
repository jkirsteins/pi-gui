# Proposal

## Why

When the user opens New thread, the sidebar still highlights the row of the last thread they opened. It looks as if that thread is on screen, but the main area shows the New thread page. Scheduled and Backlog do the same.

## What Changes

- A thread row in the sidebar is highlighted only while the thread view is on screen (`activeView === "threads"`).
- On New thread, Scheduled and Backlog no thread row is highlighted. Scheduled and Backlog keep the highlight on their own nav item.
- Clicking a thread highlights its row again, as today. The scenarios check this for a row in a folder group and for a pinned row. The fix applies the same rule to the other row kinds, because they all read one value.
- The selected thread stays selected. Only the highlight changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `sidebar-nav`: a thread row is highlighted only on the thread view.

## Impact

The change is written against `origin/jk` (fe8c19bc). This branch must first merge `origin/jk`; it is 643 commits behind.

- `apps/desktop/src/features/threads/sidebar.tsx`: a thread row is active only when the thread view is on screen. This replaces the run-view-only rule and removes the now unused `runViewActive` context field.
- `apps/desktop/tests/core/sidebar-nav.spec.ts`: two new tests.
- `apps/desktop/tests/core/model-scope-toggle.spec.ts`: one step reached the thread through the highlighted row while the New thread page was open. It now finds the row by the selected thread's id.
- Out of scope: the folder row highlight, the reveal of a selected nested thread, the run rows' own highlight, and Settings, Skills and Extensions (they replace the sidebar).
