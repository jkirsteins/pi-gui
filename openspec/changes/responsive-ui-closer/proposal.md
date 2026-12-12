# Proposal

## Why

The UI must never wait on Electron's main process for a user action. TASK-204.1 to TASK-204.8 moved renderer actions onto the shared action helper (`runStateAction` in `apps/desktop/src/app/actions/use-desktop-actions.ts`). Nothing stops new code from calling main directly again. Three actions still bypass the helper. A send failure that main reports shows twice: once in the helper's alert under the composer and once in the composer error banner. No test walks the main flows with main slowed. This change (backlog TASK-204.9, epic TASK-281) closes these gaps.

## What Changes

- A new guard, `scripts/check-action-helper.mjs` with its test `scripts/check-action-helper.test.mjs`, runs in `pnpm test:guards` (part of `pnpm check`). It fails when renderer code uses a `PiDesktopApi` method that returns `Promise<DesktopAppState>` outside the `run` function of a helper request. It ships with no allowlist of call sites. Its exemptions are rules, not sites: the pure read `getState`, the debounced draft autosave (`updateComposerDraft` in `use-composer-draft-sync.ts`), and the helper's own folder `apps/desktop/src/app/actions/`. Its test proves it fails on bypassing samples. The existing `sendSync` guard (`scripts/renderer-sync-ipc.test.mjs`) stays as it is.
- The thread menu wrapper in `use-thread-actions.ts` builds full helper requests, so the guard sees its calls inside `run`.
- Three actions move onto the helper, each with a pending state at once and an inline error:
  - Sidebar drag reorder of pinned threads and of projects. The new order still shows at once and does not snap back.
  - The fork dialog's "Fork thread" button.
  - The workflow board's "Approve N designs" button.
- `updateSnapshot` in `apps/desktop/src/app/desktop-app-state.ts` is deleted. It has no callers.
- One owner per error. Main remembers which window's page sent the request that recorded a thread's error, while that request runs. A reload starts a new page, which owns none of the old errors. The window state gets a new flag, `lastErrorShownInline`, set in every reply and push to that page only. The composer error banner skips `lastError` when the flag is set, because the helper already shows that error inline. The banner keeps every error no helper action of that window reported: run failures, errors found later in the background, errors of another window's request, and errors the window sets itself (image too large on a drop, `/tree` misuse). No message text is compared.
- A new core test walks send, stream, stop, thread switching, settings, drafts and restart with every main IPC handler slowed by 2 seconds. Each step asserts that the UI reacted and showed its pending state before main answered.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `renderer-ipc`: adds the guard against state calls outside the action helper, its wiring into `pnpm check`, and the removal of `updateSnapshot`.
- `action-feedback`: adds the three migrated actions, the single owner of a reported error, and the slow-main walkthrough.

## Impact

- Guard: new `scripts/check-action-helper.mjs`, `scripts/check-action-helper.test.mjs`; root `package.json` (`test:guards`).
- Renderer: `apps/desktop/src/app/actions/action-keys.ts`, `apps/desktop/src/app/desktop-app-state.ts`, `apps/desktop/src/app/App.tsx`, `apps/desktop/src/features/threads/hooks/use-thread-actions.ts`, `apps/desktop/src/features/threads/sidebar.tsx`, `apps/desktop/src/features/conversation/hooks/use-tree-fork-modals.tsx`, `apps/desktop/src/features/workflows/workflow-board.tsx`, `apps/desktop/src/features/conversation/hooks/use-session-composer.tsx`.
- Main: `apps/desktop/electron/application/action-error-scope.ts`, `apps/desktop/electron/ipc/register-desktop-ipc.ts`, `apps/desktop/electron/conversation/session-state-map.ts`, `apps/desktop/electron/application/app-store.ts`, `apps/desktop/electron/windows/window-owner.ts`.
- Contract: `apps/desktop/contracts/desktop-state.ts` gets the optional field `lastErrorShownInline`.
- Tests: new `apps/desktop/tests/core/composer-error-owner.spec.ts` and `apps/desktop/tests/core/slow-main-walkthrough.spec.ts`; new tests in `sidebar-ordering.spec.ts`, `fork-from-message.spec.ts`, `epic-workflow.spec.ts` and `tests/unit/action-error-scope.spec.ts`; banner lookups for errors that now show inline move to the inline alert (design.md Decision 5); `updateSnapshot` tests and checks are removed.
- Not in this change: TASK-281.17 (errors the window sets vanish on a state push), OS calls that return no app state, the scheduled tasks view's own `lastError` banner, and `loginProvider`, which main answers outside the error scope (design.md Decision 6). TASK-204 is archived and is not edited.
