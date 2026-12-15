## Why

The user's pi-gui window went blank after about 28 hours: the renderer ran out of V8 memory and crashed, and nothing loaded the window again. Two problems multiply each other. Every action reply from main carries the whole app state, about 107 MB for the user's data. The renderer also keeps old copies of the state alive through stale closures, so its heap grows by 40 to 110 MB per action until it dies.

## What Changes

- Main never sends the full child thread records (`orchestrationChildren`) to a window. Action replies and state requests now drop them, as state pushes already do.
- Main shares equal runtime parts across workspaces. When main builds `runtimeByWorkspace`, workspaces whose model list, provider list, skill or extension record is equal get the same object. IPC keeps shared objects shared, so a window gets one copy. The state type and the renderer do not change. For the user's data a reply drops from 112 MB to about 3 MB.
- The renderer stops keeping old states alive. Functions that memoized callbacks capture get a stable identity that does not hold an old render. The module-level overlay cache no longer pins an old state.
- Main reloads a window whose renderer crashed, and logs the reason and exit code. After 3 automatic reloads within 60 seconds, the next crash shows a plain error page with a Reload button instead of reloading again.

Out of scope:

- Actions that return a revision or a change instead of the full state (73 IPC methods). This is a possible later backlog task. This change does not file it.
- Main-process memory, and the one runtime process per opened thread (about 125 MB each).

## Capabilities

### New Capabilities

- `window-state-payload`: what main sends a window as app state. No child records, and one copy of equal runtime parts.
- `renderer-memory`: the window frees old app states, so repeated actions do not grow its memory.
- `renderer-crash-recovery`: main reloads a crashed window, logs why, and stops on an error page after repeated crashes.

### Modified Capabilities

- `state-pushes`: the crash scenario of "A window that misses a push catches up" no longer reloads the window by hand. Main reloads it.

## Impact

- `apps/desktop/electron/windows/window-owner.ts`: the window projection drops child records. `stateForWindow` always drops them.
- `apps/desktop/electron/ipc/register-desktop-ipc.ts`: the state request goes through `stateForWindow`.
- New `apps/desktop/electron/application/runtime-sharing.ts`, called from `serializeEffectiveRuntimeState` in `app-store.ts`.
- New `apps/desktop/src/lib/use-stable-callback.ts`. Changes in `App.tsx`, `use-app-actions.ts`, `use-slash-menu.tsx`, `use-mention-menu.tsx` and the other hooks the retention check points at. `desktop-app-state.ts` changes its overlay cache.
- New `apps/desktop/electron/windows/renderer-crash-recovery.ts`, attached in `createWindow` in `main.ts`. `window-owner.ts` does not restart publishing for the error page.
- Tests: new `tests/unit/runtime-sharing.spec.ts`, `tests/core/window-state-payload.spec.ts`, `tests/core/renderer-memory.spec.ts`, `tests/core/renderer-crash-recovery.spec.ts`. The crash test in `tests/core/delta-state-pushes.spec.ts` drops its manual reload.
