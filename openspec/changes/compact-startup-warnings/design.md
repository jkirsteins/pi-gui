## Context

Today `apps/desktop/src/app/App.tsx` (around line 1069) draws `snapshot.startupDiagnostics` as a red box (`.startup-diagnostics`, test id `startup-diagnostics`) at the top of the main pane. Every view shows it. It joins all items into one line of text, has no height limit and cannot be closed. App.tsx:841 adds the class `main--with-startup-diagnostics`, which gives the main grid an extra row (`main.css`).

Main builds the items in `initializeInternal()` in `apps/desktop/electron/application/app-store.ts`. The type is `StartupDiagnostic` (`scope`, `message`, optional `workspacePath`) in `apps/desktop/contracts/desktop-state.ts`. Items come from:

- Paths that stop startup early: `ui-state.json` cannot load, saved UI state cannot be restored, saved attachments cannot be validated, legacy state cannot be migrated. Each calls `blockPersistence()`, sets `startupDiagnostics` on the state, emits and returns.
- Paths that go on: skipped saved attachments, `scheduled-tasks.json` cannot load, saved pauses cannot load, one item per saved folder that does not exist (`unavailableStartupWorkspace`, with `workspacePath`), and the final catch "startup recovery failed".
- `syncStartupWorkspace` later appends items with `workspacePath` for folders given at launch whose sync fails.

This change touches only the renderer. Detection, the state contract and main stay as they are.

## Goals / Non-Goals

**Goals:** the confirmed understanding: no box in any view, one sidebar entry with a count, a full list that scrolls in its own bounded area, missing folders grouped under one heading, other problems listed by message, nothing shown with no problems.

**Non-Goals:**

- Changing which problems startup detects, or their messages.
- The removed-worktree cleanup in pull request #201 (change `single-worktree-removal-path`).
- Dismissing or clearing problems, actions per problem (remove the folder, open the file), and copying the list.

## Decisions

### 1. The list is a modal dialog, not a popover or a view

The entry opens a modal dialog built on the existing `extension-dialog-backdrop` and `extension-dialog` classes, as in `apps/desktop/src/app/phone-confirm-dialog.tsx`. Reasons:

- The sidebar is about 236 px wide (the spike measured the old box starting at x = 236). Missing folders are long paths (worktrees under `~/Library/Application Support/pi/worktrees/...`). A popover anchored to the sidebar would cut or wrap them badly. The dialog is up to 560 px wide.
- `.extension-dialog` already has `max-height: calc(100vh - var(--window-titlebar-height) - 48px)` and is a flex column. The list only needs `min-height: 0; overflow-y: auto`, so it scrolls and the dialog stays inside the window.
- A new view would need a new `AppView` value. That touches the state contract, view switching, persisted view state and startup selection, all for read-only text. The dialog is renderer state only.
- Other surfaces already respect `aria-modal="true"` (`secondary-surface.tsx` line 41 skips its own Escape handling while one is open).

### 2. Where the entry sits and what it says

The entry is one more `sidebar__nav-item` button in `.sidebar__nav` in `apps/desktop/src/features/threads/sidebar.tsx`, after Settings. It has the test id `sidebar-startup-problems`, a warning icon and the text from `t("startupProblems.entry", { count })`. It uses a warning colour (`--error-ink`) so it stands out from the other entries. `Sidebar` gets a new prop `startupDiagnostics: readonly StartupDiagnostic[]`; App.tsx passes `snapshot.startupDiagnostics`. The count is `startupDiagnostics.length`. The entry is not rendered when the length is 0.

### 3. Grouping

- Items with `workspacePath` go under the heading "Saved projects not found", in state order, one line each with the full `workspacePath`. The full path is shown, not the folder name: many worktree folders have similar names, and the user needs the path to find them.
- Items without `workspacePath` are listed first, in state order, one line each with `message`.
- The heading shows only when there is at least one folder item.

The heading and the folder lines sit together in one `<section>` (test id `startup-problems-folders`), with the heading first, so a test can prove the lines are under it.

The list is a focus target (`tabIndex={0}`, `role="region"`, labelled with the title), so keyboard users can Tab to it and scroll it with the arrow keys, Page Up, Page Down, Home and End. `trapDialogFocus` already includes `[tabindex]` elements. Focus starts on Close.

Test ids: the dialog `startup-problems-dialog`, the scrolling list `startup-problems-list`, each line `startup-problem`, the folder group `startup-problems-folders`, the heading `startup-problems-folders-heading`.

### 4. Copy

New keys in `apps/desktop/src/i18n/messages/en.ts`:

```ts
"startupProblems.entry": "{count} startup problems",
"startupProblems.entry_one": "{count} startup problem",
"startupProblems.entry_other": "{count} startup problems",
"startupProblems.title": "Startup problems",
"startupProblems.foldersHeading": "Saved projects not found",
"startupProblems.close": "Close",
"startupProblems.toggleLabel": "Toggle sidebar (startup problems)",
```

### 5. Collapsed sidebar

App.tsx:971 does not render the sidebar at all while it is collapsed, so the entry cannot show then. The user chose to mark the sidebar toggle button (`SidebarToggleButton` in `apps/desktop/src/features/threads/sidebar-toggle-button.tsx`, test id `sidebar-toggle`) instead.

- The mark is a small dot, not a count badge. The toggle is a small icon button, and a count such as "224" would crowd it. The dot only has to say "open the sidebar"; the entry one click away gives the count.
- `SidebarToggleButton` gets a new prop `startupProblems: boolean`. App.tsx passes `snapshot.sidebarCollapsed && snapshot.startupDiagnostics.length > 0`.
- When the prop is true, the button holds `<span className="sidebar-toggle__dot" data-testid="sidebar-toggle-startup-dot" />`, drawn in `--error-ink` at the button's top right corner. Its `aria-label` becomes "Toggle sidebar (startup problems)". The copy key is `startupProblems.toggleLabel`.
- The toggle is hidden in views where `canTogglePrimarySidebar` is false. The dot is hidden with it there. That is accepted.

### 6. Existing tests that read the old box

These tests assert text in `getByTestId("startup-diagnostics")`. They move to the new list through one helper, `openStartupProblems(window): Promise<Locator>`, in `apps/desktop/tests/helpers/electron-app.ts`. It clicks `sidebar-startup-problems` and returns `startup-problems-list`.

- `tests/core/ui-state-persistence.spec.ts` (line 284)
- `tests/core/persistence.spec.ts` (lines 331, 497, 561)
- `tests/core/composer-image-limits.spec.ts` (lines 173, 249, 324)
- `tests/core/saved-data-validation.spec.ts` (lines 49, 87, 88)

The test "preserves durable ui state when one startup workspace is unavailable" in `persistence.spec.ts` seeds `sidebarCollapsed: true` and later checks that the saved `sidebarCollapsed` is unchanged. Opening the sidebar there would change that. So its two box checks (lines 497 and 561) become checks on `getDesktopState(window).startupDiagnostics`: an item with `scope: "workspace"` and the unavailable workspace path. The second run already checks this; the third run gets the same check. The composer-image-limits tests close the dialog with Escape after reading it, before they use the composer.

## Spikes

Run on 2026-12-21 from `/tmp/startup-spike` with a scratch Playwright spec that imports `apps/desktop/tests/helpers/electron-app.ts`, after `pnpm build` in this worktree.

1. Launch with 40 folders that do not exist as `initialWorkspaces` and `scheduled-tasks.json` = `{not json`. Result: `startupDiagnostics` has 41 items. One has `scope: "application"` and the message "Scheduled tasks could not be loaded: Invalid scheduled-tasks at ...". 40 have `scope: "workspace"` and `workspacePath`. `sidebar-scheduled` is visible. The old box was 140 px high at 40 folders. So folders given at launch that do not exist are a fast and reliable way to seed many folder problems; no catalog file needs to be written.
2. Launch with `ui-state.json` = `{not json`. Result: startup stops early with one item, "Invalid ui-state at <path>; original data was retained. ...". `sidebarCollapsed` is `false`, and `sidebar-scheduled` is visible. So the sidebar renders on the early-stop path, and the entry can show there.

## Review bar

The scenario checks run the real Electron app. They prove:

- that no `startup-diagnostics` box is in the DOM, in the threads view and the Scheduled view;
- the entry's presence, absence and count text, including the early-stop path;
- the grouping and the line count in the dialog, a non-folder message line, that the list scrolls (`scrollHeight > clientHeight`) and that the dialog's bottom edge is inside the window;
- that the folder lines are inside the group under the heading, and the other line comes before it;
- that Tab reaches the list, End scrolls it and Shift+Tab returns to Close;
- that the Scheduled view really shows before the second no-box check;
- that Escape and Close close the dialog;
- that the toggle dot shows while the sidebar is collapsed with problems, and not when it is open or there are no problems.

They leave out, as accepted risk: the entry's colour, icon and exact place in the nav; the dialog's look; long paths wrapping well; the dot's look and position; the narrow-window sidebar drawer; views that hide the toggle (Decision 5); and the other startup problem kinds (attachments, pauses, restore, migration, recovery failure), which use the same rendering path as the two kinds checked.

## Risks / Trade-offs

- [Collapsed sidebar hides the entry] -> The toggle shows a dot, Decision 5.
- [A modal dialog blocks the window while open] -> It is opened only on purpose and closes with Escape.
- [Problems from `syncStartupWorkspace` arrive after first paint] -> The entry reads the live state, so its count updates when they arrive.
