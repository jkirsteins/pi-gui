# Tasks

## 1. Test first

- [x] 1.1 Add `apps/desktop/tests/core/sidebar-nav.spec.ts` with the five tests named in `specs/sidebar-nav/spec.md`, and a `test:core:sidebar-nav` script in `apps/desktop/package.json` modeled on `test:core:sidebar-stage-badge`. Verify: `pnpm --filter @pi-gui/desktop run test:core:sidebar-nav` fails on "sidebar shows only new thread, scheduled and settings" before the change.

## 2. Remove the nav entries

- [x] 2.1 In `apps/desktop/src/features/threads/sidebar.tsx`, remove the Threads, Skills and Extensions nav buttons, the `onOpenSkills` / `onOpenExtensions` props and the `SkillIcon` / `ExtensionIcon` imports (keep `FolderIcon`, used elsewhere), and stop passing those props in `apps/desktop/src/app/App.tsx` (keep `openSkills` / `openExtensions` there, the command palette uses them). Verify: `pnpm --filter @pi-gui/desktop run test:core:sidebar-nav` passes and `pnpm --filter @pi-gui/desktop typecheck` and `pnpm lint` pass.

## 3. Update existing tests

- [x] 3.1 Change every desktop test that clicked the sidebar "Skills", "Extensions" or "Threads" button to reach the same surface through Settings ("Skills and extensions", then the tab) or the command palette, and replace assertions that the "Threads" button is visible with an equivalent thread-view check. Files known to do this: `tests/core/sidebar-toggle.spec.ts`, `extension-dock-reload.spec.ts`, `skills-settings.spec.ts`, `extensions.spec.ts`, `extension-command-compatibility.spec.ts`, `extension-examples.spec.ts`, `window-controls.spec.ts` (re-grep for others). Verify: each changed spec file passes when run on its own.

## 4. Desktop check

- [ ] 4.1 Run the app, confirm on the real Electron window that the sidebar shows New thread, Scheduled and Settings only, and save a screenshot of the sidebar to the PR. Verify: screenshot attached.
