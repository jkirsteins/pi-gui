# Proposal

Backlog task: TASK-275 (epic TASK-281, pi-gui stays responsive).

## Why

The lag probe (TASK-246) shows that the window's handling of state pushes is the largest source of the lag the user feels. In real sessions main sends about 5,000 `pi-gui:state-changed` pushes per hour. Each push is the whole app state. The window spends about 14 ms per push taking it in and about 18 ms per render of the whole App, and the sidebar re-renders on every push. 126 of 143 slow composer key presses happened during such a window stall, and typing waited a median 560 ms.

A spike (see design.md) shows where the time goes. Copying a full state through the preload bridge costs about 15 times more than copying a small change. React `memo` cannot help today, because every push gives the window all-new objects.

## What Changes

- Main batches state pushes. Each window gets at most one push per 50 ms. A single change after a quiet moment still goes out at once.
- Main sends each window only what changed since the last push to that window: changed top-level values, changed workspaces, changed or added threads, and changed or removed entries of keyed records (the model catalog among them). The window rebuilds the full state from its last push and the change. Unchanged objects keep their identity.
- **BREAKING (internal IPC)**: the `pi-gui:state-changed` payload becomes a push with a kind (`full` or `delta`) and a per-window sequence number. A new renderer-to-main message asks for a full push.
- A window that gets a change it cannot apply (it reloaded, or it missed a push) asks main for a full push and ignores changes until it arrives. Main sends a full push to a new window, and as the first push when a window whose renderer crashed loads again.
- Batching keeps two things the window relies on: the composer draft sync source of the first push that carries a new sync nonce, and extension UI updates that arrive while a push waits.
- The sidebar, each sidebar thread row and the conversation timeline re-render only when their own inputs change. A push that changes one thread re-renders that thread's row and not the others. A key press in the composer re-renders neither the sidebar nor the timeline.
- Row time labels ("5m") keep advancing on their own clock, because rows no longer re-render on every push.
- A test-only render counter (on when `PI_APP_TEST_RENDER_COUNTS=1`) lets tests count renders per component and per row.

Out of scope: a slice store with `useSyncExternalStore` selectors, and reducing how many session events main receives (TASK-276). Action replies keep carrying the full state as today.

## Capabilities

### New Capabilities

- `state-pushes`: how main delivers app state to each window - batching, changes instead of full copies, catching up after a gap, and what batching must keep.
- `render-scope`: which parts of the window re-render for a state push or a key press, and that row time labels keep advancing.

### Modified Capabilities

None.

## Impact

- Contracts: `apps/desktop/contracts/ipc.ts` (`PiDesktopStatePush`, `PiDesktopApi.resendState`, `renderCounts`, a new channel), a new `apps/desktop/contracts/desktop-state-delta.ts`, a new `apps/desktop/contracts/render-counts.ts`.
- Main: `apps/desktop/electron/windows/window-owner.ts`, new `apps/desktop/electron/windows/state-delta.ts` and `apps/desktop/electron/windows/state-push-scheduler.ts`, `apps/desktop/electron/ipc/register-desktop-ipc.ts`, `apps/desktop/electron/main.ts` (window argument), `apps/desktop/electron/preload.ts`.
- Renderer: `apps/desktop/src/app/desktop-app-state.ts`, `apps/desktop/src/app/App.tsx` (no net growth), `apps/desktop/src/features/threads/sidebar.tsx`, `apps/desktop/src/features/threads/thread-groups.ts`, `apps/desktop/src/features/threads/hooks/use-thread-actions.ts`, `apps/desktop/src/features/conversation/conversation-timeline.tsx`, `apps/desktop/src/features/conversation/composer-panel.tsx`, new `apps/desktop/src/lib/render-counts.ts`, `apps/desktop/src/lib/stable-props.ts` and `apps/desktop/src/lib/relative-time.ts`.
- Tests: new `apps/desktop/tests/unit/state-delta.spec.ts`, `apps/desktop/tests/unit/state-push-scheduler.spec.ts`, `apps/desktop/tests/core/delta-state-pushes.spec.ts`, `apps/desktop/tests/core/render-scope.spec.ts`; updates to `apps/desktop/tests/unit/desktop-app-state.spec.ts`, `apps/desktop/tests/core/multi-window.spec.ts` and `apps/desktop/tests/core/orchestration-runtime-tools.spec.ts`, which read push payloads.
