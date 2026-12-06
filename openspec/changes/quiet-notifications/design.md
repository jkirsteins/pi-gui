## Context

`apps/desktop/electron/platform/notification-manager.ts` turns three session events into OS notifications for any thread that is not being viewed: `runCompleted` ("Agent finished responding"), `runFailed` (error message) and `hostUiRequest` dialogs and warning/error notices. It has no idea of lifecycle roles. Each kind is gated by a preference (`backgroundCompletion`, `backgroundFailure`, `attentionNeeded`).

The lifecycle plugin already talks to the host over pi's extension event bus: it emits `pi-gui:archive-task` with `{ sessionId }`, and the orchestration runtime extension (loaded in every session) listens and acts for the matching session. Facts checked while designing:

- `ask_user`, the `set_stage` approval card and the archive offer card are `ctx.ui.select` / `ctx.ui.confirm` calls, so they reach the notification manager as `hostUiRequest` dialogs.
- The archive offer card is shown at the end of a lead's run when the task is in stage done (`shouldOfferArchive` in `plugins/lifecycle/src/archive-offer.ts`), and not again once the user chose "Keep open".
- A worker's failed or ended run already wakes its lead with a "[Worker run ended]" notice carrying the status (`apps/desktop/electron/orchestration/child-completion-notice.ts`).
- The plugin restores a thread's role from a custom session entry on `session_start`, so the role is known again after a restart.
- `node --test --test-name-pattern` runs the plugin's `.ts` tests on the repo's Node (v26).

## Goals / Non-Goals

**Goals:** the behaviour in `specs/desktop-notifications/spec.md`; role and stage policy lives in the plugin; the host only applies a per-session signal.

**Non-Goals:** sidebar indicators (TASK-129), idle-lead detection (TASK-85), new notification settings.

## Decisions

### 1. Remove the finished-run notification in the host, not per role

No thread notifies on `runCompleted` any more, so this is not a role decision; the `runCompleted` branch and its dedupe set are deleted from the notification manager. Alternative considered: keep it and have the plugin silence it per role. Rejected: plain threads must be quiet too, and they may run without the plugin.

### 2. Two plugin -> host events

- `pi-gui:notifications-muted` with `{ sessionId }`: the plugin emits it when a thread gets a worker role (on the brief's `input`) and on `session_start` when a restored role is a worker role. The host marks that session as muted for the life of the process; a muted session produces no notification of any kind.
- `pi-gui:notify` with `{ sessionId, body }`: the plugin emits it for the lead's monitor notification. The host shows it with the thread's title as the notification title, through the same path as other notifications, so the "not for the thread being viewed" rule and click-to-open still apply. It is gated by the `attentionNeeded` preference.

The host listener follows the `archiveTaskEvent` pattern: a session-scoped extension listens on `pi.events`, checks `sessionId` against its own session, and calls into the notification manager through a small bridge (`muteSession(ref)`, `notify(ref, body)`). Alternative considered: a lifecycle-specific setting stored in app state. Rejected: it would put role knowledge in the fork.

The mute is held in memory only. It is re-sent on every `session_start`, and a session that is not loaded produces no events, so nothing needs persisting.

### 3. The plugin's decision is one pure function

`plugins/lifecycle/src/notifications.ts` exports a function that takes the thread's assignment, the task state and whether the monitor notification was already sent, and returns `{ muted: boolean, body?: string }`. The extension wiring only calls it and emits the events. This is what `plugins/lifecycle/test/notifications.test.ts` covers.

Monitor body: `<task name>: the pull request is ready to merge. Merge it, or tell the lead to.`

### 4. Monitor notifies once per entry, remembered in the task state

At the end of a lead's run (the same hook the archive offer uses), if the stage is monitor and the task state has no `notified: "monitor"`, the plugin emits `pi-gui:notify` and writes `notified: "monitor"` to `.pi/task/state.json`. `set_stage` clears `notified` on every stage change, so re-entering monitor notifies again. `readState` must keep the field, like `archiveOffer`.

### 5. Done is announced by the archive offer card

The archive offer card already appears at the end of the lead's run in stage done, and as a dialog it notifies. The plugin sends no separate done notification, so reaching done produces exactly one.

### 6. Remove the "Background completion" preference

`backgroundCompletion` is removed from `NotificationPreferences`, its defaults, IPC validation, the Settings section and the i18n messages. Persistence ignores the old key when it loads. The onboarding check (`notificationPreferencesEnabled`) uses the two remaining preferences.

## Risks / Trade-offs

- [A worker's sign-in or confirm dialog no longer notifies, so the user may not see it until they open the worker or the lead says so] -> Chosen by the user; the dialog stays pending in the worker thread and the sidebar still marks it.
- [A muted event arrives before the brief's `input` handler emits the mute] -> The mute is emitted while handling the brief, before the worker's run starts, so no worker event can come earlier.
- [Users relying on "Agent finished responding" lose it] -> Intended; recorded as BREAKING in the proposal.
