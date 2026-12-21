## 1. Tests first

- [x] 1.1 Write `apps/desktop/tests/core/startup-problems.spec.ts` with the five tests named in the `startup-problems` delta spec. Seed missing folders by passing folders that do not exist as `initialWorkspaces` to `launchDesktop`, and seed the other problems by writing `{not json` to `scheduled-tasks.json` or `ui-state.json` in the user data dir before launch. Run them and see them fail.
- [x] 1.2 Add `openStartupProblems(window: Page): Promise<Locator>` to `apps/desktop/tests/helpers/electron-app.ts`. It clicks `sidebar-startup-problems`, waits for `startup-problems-dialog` and returns `startup-problems-list`.

## 2. Remove the box

- [x] 2.1 In `apps/desktop/src/app/App.tsx`, remove the `startup-diagnostics` block and the `main--with-startup-diagnostics` class.
- [x] 2.2 In `apps/desktop/src/styles/main.css`, remove the `.main--with-startup-diagnostics`, `.main--with-side-panel > .startup-diagnostics` and `.startup-diagnostics` rules.

## 3. Sidebar entry and dialog

- [x] 3.1 Add the copy keys from design Decision 4 to `apps/desktop/src/i18n/messages/en.ts`.
- [x] 3.2 Add `apps/desktop/src/features/startup-problems/startup-problems-dialog.tsx`: a modal dialog on `extension-dialog-backdrop` / `extension-dialog`, with the title, the scrolling list grouped as in design Decision 3, a Close button, Escape to close, and `trapDialogFocus` for Tab. Use the test ids from Decision 3.
- [x] 3.3 In `apps/desktop/src/features/threads/sidebar.tsx`, add the `startupDiagnostics` prop and the `sidebar-startup-problems` entry after Settings (Decision 2). It opens the dialog. App.tsx passes `snapshot.startupDiagnostics`.
- [x] 3.4 Add styles: the entry in the warning colour in `sidebar.css`; the list with `min-height: 0; overflow-y: auto` and the heading in `main.css`.
- [x] 3.5 Add the `startupProblems` prop and the dot to `SidebarToggleButton`, with the `startupProblems.toggleLabel` copy key and the `.sidebar-toggle__dot` style (design Decision 5). App.tsx passes `snapshot.sidebarCollapsed && snapshot.startupDiagnostics.length > 0`.
- [x] 3.6 Run the five `startup-problems.spec.ts` tests and see them pass.

## 4. Move the old box checks

- [x] 4.1 Move the `startup-diagnostics` checks listed in design Decision 6 to `openStartupProblems`, except the two in "preserves durable ui state when one startup workspace is unavailable", which check `startupDiagnostics` in the app state instead. Close the dialog with Escape before later steps use the window.
- [x] 4.2 Run `rg -n "startup-diagnostics" apps/desktop` and get no hits. Run the changed tests in `ui-state-persistence.spec.ts`, `persistence.spec.ts`, `composer-image-limits.spec.ts` and `saved-data-validation.spec.ts`, and `pnpm --dir apps/desktop run typecheck`.

## 5. Review fixes (PR #210, review of 574b1722)

- [x] 5.1 Keyboard scroll (finding 1). In `startup-problems-dialog.tsx`, make the list a focus target: `tabIndex={0}`, `role="region"`, `aria-label={t("startupProblems.title")}`, and a visible `:focus-visible` outline in `main.css`. `trapDialogFocus` already includes `[tabindex]` elements, so Tab and Shift+Tab then move between the list and Close. Focus still starts on Close. In the test "the startup problems list groups missing folders and scrolls inside the window": press Tab and expect the list to be focused; press End and expect `scrollTop > 0`; press Shift+Tab and expect Close to be focused. See the test fail before the fix and pass after it.
- [x] 5.2 Grouping order (finding 2). In the dialog, wrap the heading and the folder rows in `<section data-testid="startup-problems-folders">`, with the heading as its first child. In the same test, assert that the section's first child is the heading, that it holds exactly 40 `startup-problem` rows whose texts are the 40 missing paths, and that the one "Scheduled tasks could not be loaded" row is outside the section and before it in document order (`compareDocumentPosition`). Prove the check: move the heading below the rows by hand, see the test fail, then revert.
- [x] 5.3 Scheduled view mounted (finding 3). In "many startup problems show as one sidebar entry and no box", after clicking `sidebar-scheduled`, `await expect(window.getByTestId("scheduled-tasks-view")).toBeVisible()` before the no-box checks.
- [x] 5.4 Run all five `startup-problems.spec.ts` tests and `pnpm --dir apps/desktop run typecheck`.
