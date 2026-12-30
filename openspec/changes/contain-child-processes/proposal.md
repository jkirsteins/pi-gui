## Why

Processes that agents start in pi-gui can keep running after pi-gui is gone. On 2026-12-15 an agent's test run started an Electron app in its own process group. pi-gui quit, but the test app kept running. macOS still counted pi-gui as running because of it. The user then used Force Quit in the Dock, and macOS asked "pi-gui was closed. Allow this app to run in the background in the future?". On 2026-12-29, 100 such processes had to be ended by hand. Some were 3 days old.

Today pi-gui ends only the process groups that a runtime process starts directly. A process that starts its own group or session escapes. After a crash or a force quit, nothing ends the leftovers (TASK-399).

The user wants these leaks gone, not reduced.

## What Changes

- macOS puts every process that pi-gui starts, directly or through agents, in one group that a process cannot leave by itself. macOS calls this group a coalition. pi-gui uses it to find every leftover.
- On a normal quit, pi-gui ends every other process in its coalition before it exits. It asks first (SIGTERM), so that a dev server can clean up, and forces a process that still runs 2 s later (SIGKILL). It shows no prompt.
- A small helper program, the watchdog, starts with pi-gui. It sleeps until pi-gui is gone for any reason: quit, crash or force quit. Then it ends what is left in the coalition, and exits.
- At launch, the watchdog also ends leftovers of earlier runs whose watchdog was killed too. To make this certain, pi-gui starts nothing else until the watchdog has recorded the run. In normal use this wait is about 20 ms.
- pi-gui and the watchdog do this only when pi-gui leads its coalition, that is, when macOS itself started it (Dock, Finder, Spotlight, `open`). When a terminal, a test runner or `pnpm dev` starts pi-gui, they do nothing, and today's behaviour stays.
- Apps that macOS starts for pi-gui, such as an editor from "Open in editor", are in their own coalition. They keep running.
- "Restart" in the error screen opens the new pi-gui through macOS, so that the new pi-gui leads its own coalition.

Out of scope: Windows (TASK-400), Linux (TASK-401), processes that must outlive pi-gui on purpose (TASK-250), the quit prompts, and how processes are started.

## Capabilities

### New Capabilities

- `process-containment`: on macOS, no process that pi-gui starts outlives pi-gui.

### Modified Capabilities

None. The quit time in `app-quit` and the runtime shutdown in `runtime-processes` stay as they are.

## Impact

- `apps/desktop/resources/process-guard.c` (new): the helper program.
- `apps/desktop/scripts/build-notification-status-helper.mjs`, `apps/desktop/electron-builder.yml`, `apps/desktop/scripts/assert-packaged-runtime-deps.mjs`: build, package and check the helper.
- `apps/desktop/electron/platform/process-guard.ts` (new) and `apps/desktop/electron/main.ts`: start the watchdog, end leftovers on quit, restart through macOS.
- `apps/desktop/tests/core/process-guard.spec.ts`, `apps/desktop/tests/production/packaged-process-guard.spec.ts` and test helpers (new), and one new script in `apps/desktop/package.json`.
- Behaviour the user will notice: everything started from pi-gui's own terminal panel ends with pi-gui too, for example a `tmux` server or a dev server started with `nohup`.
- Backlog: TASK-399.
