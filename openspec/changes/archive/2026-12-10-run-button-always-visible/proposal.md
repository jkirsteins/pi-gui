## Why

The Run button in a project header is hidden until the row is hovered or focused. The `+` and `...` buttons next to it are always visible. The `project-actions` change assumed that `+` and `...` were hover-only, but they never were. The result is an inconsistent header. A project with no scripts also shows a Run button that opens an empty menu.

## What Changes

- The Run button is always visible, like `+` and `...`.
- When the project has no scripts, the Run button is disabled. Its tooltip is `No scripts found in package.json or Makefile`.
- The sidebar checks each project for scripts when it shows the project. It checks again when the app window gets focus, so a new script enables the button without a restart.
- The hover-only opacity rule for `.workspace-row__run-button` is removed.

## Capabilities

### Modified Capabilities

- `project-runs`: the Run button is always visible, and it is disabled when the project has no scripts.

## Impact

- `apps/desktop/src/features/project-runs/run-menu.tsx` (`RunMenuButton`)
- `apps/desktop/src/styles/project-runs.css`
- `apps/desktop/tests/core/project-runs.spec.ts`
- No new IPC channel. No main or preload change.
