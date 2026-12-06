# Proposal

## Why

On the New thread screen the project picker only offers projects that were already added from the sidebar folder button or File > Open Folder. When the repository you want is missing, you have to leave the screen to add it. This change lets you add a folder from the picker itself (TASK-54, rescoped 2026-12-06). Automatic discovery of repositories is TASK-59, and a Settings > Projects page is TASK-60.

## What Changes

- The native `<select>` project picker on the New thread screen is replaced by a dropdown menu button. It lists the projects with the current one checked, then a divider, then "Add folder...".
- "Add folder..." opens the existing folder dialog. The chosen folder is added as a project (or the existing project for that path is reused) and selected in the picker. Cancelling changes nothing.
- The menu works from the keyboard. Moving focus through entries never opens the folder dialog; only activating "Add folder..." does.
- The New thread screen shown when there are no projects gets an "Add folder..." button that does the same.
- Test helpers and existing tests that drive the old `<select>` are moved to the new picker.

## Capabilities

### New Capabilities

- `new-thread-project-picker`: choosing and adding the project a new thread starts in, from the New thread screen.

### Modified Capabilities

(none)

## Impact

- Renderer only: `apps/desktop/src/features/threads/new-thread-view.tsx`, a new picker menu component under `apps/desktop/src/features/threads/`, its CSS, and the empty New thread screen in `apps/desktop/src/app/App.tsx`.
- It reuses the existing `pickWorkspace` IPC and its `workspacePicked` event. No main-process, preload or IPC contract changes.
- Tests: a new `apps/desktop/tests/core/new-thread-project-picker.spec.ts` and a `test:core:new-thread-project-picker` script in `apps/desktop/package.json`. Updated: `apps/desktop/tests/helpers/electron-app.ts` (`expectNewThreadWorkspace`, `startThreadFromSurface`), `apps/desktop/tests/core/sidebar-layout.spec.ts`, `apps/desktop/tests/core/model-scope-toggle.spec.ts`.
