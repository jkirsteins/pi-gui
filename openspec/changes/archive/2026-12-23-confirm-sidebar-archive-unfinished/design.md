## Context

`ThreadSessionRow` in `apps/desktop/src/features/threads/sidebar.tsx` draws every thread row in the sidebar, pinned or not. Its archive icon button calls `onAction?.(target)`. On archived rows the same button is the Restore button (`archived` is true). `splitStageTitle` in `apps/desktop/contracts/stage-title.ts` splits the stage tag and the backlog task ID off a title. `threadIndicator` in `apps/desktop/contracts/thread-groups.ts` already treats `Done`, `Merged` and `Closed` as finished. Project run rows use their own component (`apps/desktop/src/features/project-runs/run-row.tsx`) and are not thread rows.

## Goals / Non-Goals

**Goals:**
- Ask before the sidebar archive icon archives a thread that is not done.

**Non-Goals:**
- Any other archive path: thread menu, shortcut, command palette, inline question answers, agent tools.
- Restore on archived rows.
- Project run rows.
- Detecting rows that moved just before the click.

## Decisions

- Use `window.confirm`. The user chose it. It is the existing pattern in the renderer (`use-workspace-menu.tsx`, removing a project). It needs no new UI.
- Put the check in the button's `onClick` in `ThreadSessionRow`, only when `archived` is false. The other archive paths do not go through this button, so they stay unchanged with no extra code.
- Add `isFinishedStage(stage: ThreadStage | undefined): boolean` to `stage-title.ts`. It returns true for `Done`, `Merged` and `Closed`. `threadIndicator` uses it instead of its inline check, so the finished set lives in one place.
- The dialog names the thread with `splitStageTitle(title).title`, the text the row shows.
- Existing e2e tests that click the archive icon on a plain thread now get a dialog. Playwright dismisses a dialog by default when no handler is registered, so those tests would cancel the archive. Each such test registers a handler that accepts the dialog. The shared helper `archiveFromSidebar` in `apps/desktop/tests/helpers/stop-work-rig.ts` does the same.

## Spikes

- Playwright drives `window.confirm` in this Electron app. Ran `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/mcp-settings.spec.ts -g "adds, switches and removes"`. It passed. That test reads `dialog.message()`, then dismisses one confirm and accepts another, and checks the result of each.
- Threads with stage titles can be seeded with `seedNamedTextSessionFixture`, as `apps/desktop/tests/core/sidebar-stage-badge.spec.ts` does for `[Done]`, `[Merged]` and `[Closed]`.

## Review bar

The scenario checks prove, on the real Electron app: the dialog opens for a plain thread and a stage-tagged thread that is not done, with the exact message; Cancel leaves the thread unarchived; OK archives; Done, Merged and Closed threads archive with no dialog; the thread menu item and the shortcut archive with no dialog.

They leave out, as accepted risk: the command palette, inline question answers, `archive_child_threads` and project run rows (no code on those paths changes); Restore on archived rows (covered by existing tests such as `responsive-actions.spec.ts` "restore and mark as read show progress on the thread row", which would fail if Restore asked, because Playwright dismisses unhandled dialogs); the look of the native dialog.

## Risks / Trade-offs

- [The native dialog blocks the renderer while open] -> Accepted. It is short and the user chose it.
- [Existing tests break because Playwright dismisses the new dialog] -> Tasks list every affected test and helper. The implementer runs each one.
