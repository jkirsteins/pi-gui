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
