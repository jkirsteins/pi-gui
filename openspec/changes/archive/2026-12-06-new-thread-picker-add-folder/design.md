# Design

## Context

- `NewThreadView` (`apps/desktop/src/features/threads/new-thread-view.tsx`) renders the project picker as a native `<select className="new-thread__workspace">` over `rootWorkspaceOptions` (projects only, no worktrees), calling `onSelectWorkspace(id)`.
- `api.pickWorkspace()` already does the whole add flow in main (`pickWorkspaceViaDialog` -> `addPickedWorkspace` in `apps/desktop/electron/main.ts`). It opens the folder dialog, calls `store.addWorkspace(path)` (which reuses an existing project with the same path), switches to the `new-thread` view, and sends `workspacePicked`. The renderer listener in `App.tsx` then calls `newThread.setPendingWorkspaceId(id)` and `newThread.resetSurface()`, which selects the project on the New thread screen. A cancelled dialog returns the unchanged state.
- With no projects and `activeView === "new-thread"`, `App.tsx` renders an empty panel ("Open a folder to start") instead of `NewThreadView`. It is reachable with Cmd+N with no projects, or by removing the last project while on New thread. `NewThreadView` has its own "Open a folder to begin" fallback for a missing workspace, which is unreachable because the selected id falls back to the first project. That fallback is left untouched.
- Existing popover menus to copy from: `features/workbench/review-menu.tsx` (menu button, `menuitemradio` items, separator, outside-click and Escape handling, `workspace-menu` styles) and `features/threads/open-in-editor-button.tsx`. Neither has arrow-key navigation.
- Spike on 2026-12-06 in this worktree: `apps/desktop/tests/core/open-folder.spec.ts` and `sidebar-layout.spec.ts` pass in the core lane (background mode). This confirms that `stubNextOpenDialog`/`stubNextOpenDialogResult` and `getOpenDialogInvocationCount` (`tests/helpers/native-input.ts`) work there, and that a renderer-triggered `pickWorkspace` ends with the new project selected on New thread. `pnpm --dir apps/desktop run <script> --grep "<name>"` forwards `--grep` to Playwright, and a name matching no test exits 1.

## Goals / Non-Goals

**Goals:**

- A keyboard-operable menu-button picker with the projects, a divider, and "Add folder...", reusing `pickWorkspace` unchanged.
- The same add action on the no-projects New thread screen.

**Non-Goals:**

- Repository discovery (TASK-59), project management or removal UI (TASK-60), search or filtering in the picker.
- Any change to main, preload or IPC contracts.
- Changing the sidebar empty state ("Open first folder") or the unreachable `NewThreadView` fallback.

## Decisions

1. **Custom menu button, not an action entry inside `<select>`.** On Windows and Linux, arrowing through a closed native select fires `change` on every key press, so an "Add folder..." option there could open the dialog by accident. A native select also can't mix radio choices and an action with a divider. The alternative of a separate "+" icon button next to the select was rejected because the user asked for the action inside the dropdown, and a menu leaves room for TASK-59's "Found on this Mac" group and TASK-60's "Manage projects..." entry.
2. **New component `ProjectPickerMenu` in `apps/desktop/src/features/threads/project-picker-menu.tsx`.** It follows `ReviewMenu`'s structure and `workspace-menu` styles. Props: `projects` (id and name), `selectedId`, `onSelect(id)`, `onAddFolder()`. It is not built by generalizing `ReviewMenu`, which belongs to the Review toolbar and would need action items and keyboard support bolted on. Shared extraction can happen when a third menu needs it.
   - The trigger is a `<button aria-haspopup="menu" aria-expanded>` with `data-testid="new-thread-project-picker"`. Its visible text is the selected project's name followed by a chevron, and its accessible name is `Project: <name>`.
   - The menu is `role="menu" aria-label="Project"`. Projects are `role="menuitemradio"` with `aria-checked`, followed by `role="separator"` and a `role="menuitem"` "Add folder...".
   - Keyboard: Enter, Space or ArrowDown on the trigger opens the menu and focuses the checked item. ArrowDown and ArrowUp move focus with wrap-around. Enter and Space activate the focused item (native button click). Escape closes the menu and refocuses the trigger. Tab and outside clicks close the menu. Focus is moved with roving `tabIndex` (focused item 0, others -1). Activation happens only on click or Enter/Space, never on focus.
3. **Add folder calls the existing `api.pickWorkspace()` through `updateSnapshot`,** exactly like the sidebar folder button. Selection then arrives through the existing `workspacePicked` -> `setPendingWorkspaceId` path, so no new selection logic is needed in `NewThreadView`. `NewThreadView` gets one new prop, `onAddFolder`, wired in `App.tsx`. The no-projects panel in `App.tsx` gets a primary button "Add folder..." calling the same handler.
4. **Tests are end-to-end on Electron in the core lane.** A new `apps/desktop/tests/core/new-thread-project-picker.spec.ts` and a matching `test:core:new-thread-project-picker` script follow the existing `test:core:*` pattern. Helpers that read the old select (`expectNewThreadWorkspace`, `startThreadFromSurface` in `tests/helpers/electron-app.ts`) switch to the picker button text and menu, and `sidebar-layout.spec.ts` and `model-scope-toggle.spec.ts` switch from `option:checked`/`toHaveValue` to the picker button.

## Risks / Trade-offs

- [Two project names that are the same make the button text ambiguous] -> This is unchanged from today's select. Tests that need identity read `selectedWorkspaceId` from desktop state, or `data-workspace-id` on menu items.
- [Helper changes ripple into native-lane tests (`tests/native/open-folder.spec.ts` uses `expectNewThreadWorkspace`)] -> The helper keeps its signature. The native lane only runs on macOS in the foreground, so the implementer runs `pnpm --dir apps/desktop run test:native:open-folder` once to confirm.
- [Custom menus can drift from native behaviour (focus loss, scrolling with many projects)] -> The popover gets a max height with overflow scrolling, and the checked item is scrolled into view when the menu opens.
