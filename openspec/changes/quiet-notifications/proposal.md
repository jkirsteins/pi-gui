## Why

Desktop notifications fire at useless moments. Every finished run in any thread posts "Agent finished responding", including worker threads (implementer, reviewer, babysitter) whose turn ending means nothing to the user, and the lead's turns that only start a worker and wait. The notifications that matter get lost in the noise (backlog TASK-82).

## What Changes

- **BREAKING** No thread sends a notification when a run finishes. "Agent finished responding" is gone for every thread, with or without a lifecycle role.
- Worker threads (any lifecycle role other than lead) send no notifications at all: not for finished runs, failed runs, dialogs or warning/error notices. Their outcome reaches the user through the lead, which is already woken by the "[Worker run ended]" notice.
- The lead notifies only for: its dialogs (`ask_user` cards, the `set_stage` approval card, the archive offer card), its warning and error notices (for example the usage-limit warning), its own failed runs, and reaching the monitor stage. Reaching done is announced by the archive offer card, which is a dialog. A lead turn that just ends sends nothing.
- Threads with no lifecycle role keep notifications for dialogs, warning/error notices and failed runs, and lose only the finished-run notification.
- The lifecycle plugin decides which threads are silent and when the lead's monitor notification is sent. The desktop notification manager only applies what the plugin tells it per session; it knows nothing about roles or stages.
- **BREAKING** The "Background completion" toggle is removed from Settings. A saved preference for it is ignored. The lead's monitor notification falls under "Needs input or approval".
- Unchanged: notifications are still skipped for the thread the user is looking at, and clicking one still opens its thread.

Out of scope:

- Sidebar indicators (blue dot, waiting/running marks). The failing core test about the attention indicator is TASK-129.
- Notifying when the lead goes idle for other reasons (TASK-85).

## Capabilities

### New Capabilities

- `desktop-notifications`: which events in which threads produce an operating-system notification, and how the lifecycle plugin steers that per thread.

### Modified Capabilities

None.

## Impact

- `apps/desktop/electron/platform/notification-manager.ts`: drop the finished-run notification; honour a per-session mute and a plugin-requested notification.
- A host-side listener for the plugin's events, following the existing `pi-gui:archive-task` route in `apps/desktop/electron/orchestration/orchestration-runtime.ts`.
- `plugins/lifecycle`: emit the per-session mute for workers and the lead's monitor notification; remember that the monitor notification was sent in the task state.
- Notification preferences: `apps/desktop/contracts/desktop-state.ts`, `apps/desktop/electron/ipc/request-validation.ts`, `apps/desktop/electron/persistence/app-store-persistence.ts`, the Settings notifications section and `apps/desktop/src/i18n/messages/*.ts`.
- Tests: new `apps/desktop/tests/core/quiet-notifications.spec.ts` with a `test:core:quiet-notifications` script, new `apps/desktop/tests/unit/notification-preferences.spec.ts`, new `plugins/lifecycle/test/notifications.test.ts`; the finished-run tests in `apps/desktop/tests/core/notifications.spec.ts`, the toggle in `apps/desktop/tests/core/notification-onboarding.spec.ts` and `apps/desktop/tests/unit/ipc-request-validation.spec.ts` are updated.
