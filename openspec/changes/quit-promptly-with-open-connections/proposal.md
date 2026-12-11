# Proposal

## Why

Quitting pi-gui took 9 to 23 s in some desktop core tests, and sometimes more than the test harness's 30 s limit (backlog TASK-62). The tests had an open keep-alive connection to a scripted model provider, so the slow quit was blamed on that connection. Spikes show the connection is not the cause. The time goes into Chromium's own shutdown after `will-quit`: it writes its bounce-tracking database (`DIPS`, an SQLite file in the user data folder) last, and under machine load that write took up to 64 s. pi-gui never uses bounce tracking. Slow quits make the e2e lane slow and flaky, and users can see the same delay on a busy machine.

The test for a quit with an open provider connection must start its thread from the New thread surface, as review round 1 required. That start failed 2 times in 40 runs under load. It looked like a lost click, because the surface shows nothing while a start runs. In review round 1 the user chose to fix this in this task: the New thread surface shows the start in progress.

## What Changes

- The main process switches off Chromium's `DIPS` feature before the app is ready. Chromium then never creates or writes the `DIPS` database, so quit no longer waits for it.
- A new desktop core spec closes the app while its scripted provider server still holds an open keep-alive connection, and checks that the process exits within 5 s of the quit request.
- The same spec checks that the user data folder has no `DIPS` database after quit.
- The scripted provider test server reports how many client connections are open, so a test can prove a keep-alive connection is open at quit.
- `auto-title-fallback.spec.ts` drops its workaround of closing the provider servers before the app. It closes the app first, like the other specs.
- Added in review fix round 1: the New thread surface shows a thread start in progress. From the click on Start thread until the thread opens, the button is disabled, busy and named "Starting thread...". Before, the surface showed nothing while main started the thread, and a second click was ignored without a sign. A slow start then looked like a lost click, which made a shared test helper fail with a misleading message. The shared action helper from TASK-204.2 tracks the start.

## Capabilities

### New Capabilities

- `app-quit`: how fast the desktop app's process exits after a quit request, and what Chromium shutdown work pi-gui keeps out of it.

### Modified Capabilities

- `action-feedback`: adds a requirement that starting a thread from the New thread surface shows its progress until the thread opens.

## Impact

- `apps/desktop/electron/main.ts`: one command line switch before ready.
- `apps/desktop/tests/helpers/scripted-openai-server.ts`: an open connection count.
- `apps/desktop/tests/core/app-quit.spec.ts`: new spec.
- `apps/desktop/tests/core/auto-title-fallback.spec.ts`: close order.
- `apps/desktop/src/features/threads/hooks/use-new-thread-controller.tsx`, `new-thread-view.tsx`, `app/App.tsx`, `app/actions/action-keys.ts`: the start runs through the shared action helper, and the button shows its pending state.
- `apps/desktop/tests/helpers/electron-app.ts`: `startThreadFromSurface` waits on the pending state.
- `apps/desktop/tests/core/new-thread-start.spec.ts`: new spec.
- Users keep no `DIPS` file in new profiles. An existing `DIPS` file stays on disk and is no longer opened. Chromium uses `DIPS` only to clear state of sites that track users by bouncing them, and only when third-party cookies are blocked. pi-gui shows its own local UI and does not block third-party cookies, so nothing a user sees changes.
- Out of scope: the rest of Chromium's shutdown writes (`Network Persistent State`, `Preferences`, `Local Storage`), which stay as they are, and other work in epic TASK-281.
