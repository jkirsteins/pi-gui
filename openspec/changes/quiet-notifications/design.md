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

### 2. One plugin -> host event

- `pi-gui:notifications-muted` with `{ sessionId }`: the plugin emits it when a thread gets a worker role (on the brief's `input`) and on `session_start` when a restored role is a worker role. The host marks that session as muted for the life of the process; a muted session produces no notification of any kind.

The host listener follows the `archiveTaskEvent` pattern: a session-scoped extension listens on `pi.events`, checks `sessionId` against its own session, and adds the session id to a muted set. The set is owned by `main.ts` and handed to the notification manager, because restored sessions run `session_start` (and emit the mute) during store start-up, before the notification manager exists. Alternative considered: a lifecycle-specific setting stored in app state. Rejected: it would put role knowledge in the fork.

The mute is held in memory only. It is re-sent on every `session_start`, and a session that is not loaded produces no events, so nothing needs persisting.

### 3. The plugin's decision is one pure function

`plugins/lifecycle/src/notifications.ts` exports a function that takes the thread's assignment and returns whether the thread is muted. The extension wiring only calls it and emits the event. This is what `plugins/lifecycle/test/notifications.test.ts` covers.

### 4. Monitor relies on the merge card

The lifecycle plugin already shows a merge card ("PR #N is ready. Merge it?") at the end of a lead's run in stage monitor once `gh` reports the pull request ready. As a dialog it notifies, under "Needs input or approval". An earlier version of this design added a separate "ready to merge" notification; the user chose to drop it so a ready pull request notifies once, and a pull request that is not ready yet does not notify. No `pi-gui:notify` event and no `notified` task-state field exist.

### 5. Done is announced by the archive offer card

The archive offer card already appears at the end of the lead's run in stage done, and as a dialog it notifies. The plugin sends no separate done notification, so reaching done produces exactly one.

### 6. Remove the "Background completion" preference

`backgroundCompletion` is removed from `NotificationPreferences`, its defaults, IPC validation, the Settings section and the i18n messages. Persistence ignores the old key when it loads. The onboarding check (`notificationPreferencesEnabled`) uses the two remaining preferences.

## Risks / Trade-offs

- [A worker's sign-in or confirm dialog no longer notifies, so the user may not see it until they open the worker or the lead says so] -> Chosen by the user; the dialog stays pending in the worker thread and the sidebar still marks it.
- [A muted event arrives before the brief's `input` handler emits the mute] -> The mute is emitted while handling the brief, before the worker's run starts, so no worker event can come earlier.
- [Users relying on "Agent finished responding" lose it] -> Intended; recorded as BREAKING in the proposal.
