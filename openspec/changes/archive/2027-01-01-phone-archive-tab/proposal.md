## Why

A task that is archived disappears from the phone: the phone lists open threads only. The closing report the desktop writes for a task (its length, time per stage, models, disk space, and the thread's own cleanup account) can be read on the desktop alone. The user asked (2027-01-01) to see archived tasks on the phone, in a list of tasks and not of every worker thread, and agreed that the phone shows the report and not the transcript.

## What Changes

- **Protocol version 20** adds `archive_request` and `archive_list`. The list holds the archived threads the user started, newest first, 100 at most. Each has its title, project, archive time, its epic when it was a subtask, and the closing report when the desktop wrote one.
- **The desktop answers from its own Archived list.** It leaves out every thread that another thread started, so workers, helpers and designers do not show.
- **The phone has an Archive tab** next to Backlog. A row shows the title, the project and epic, and the task's length and disk space with the archive date. A tap opens the report: what the desktop measured, and under its own heading the thread's account of its cleanup.
- **An older desktop** is not asked. The tab says that the desktop needs an update.

## Limits

- **No transcript on the phone.** An archived thread's conversation stays on the desktop.
- **Reports exist only for tasks closed after 2027-01-01.** Older archived threads show their title, project and date.
- **The list is read when the tab opens,** on a pull to refresh and after a reconnect. It does not update by itself while the tab is open.

## Capabilities

### Modified Capabilities

- `remote-protocol`: version 20 with the archive list messages.
- `remote-client-core`: the Archive tab's state and view.
- `desktop-remote-api`: the desktop's answer.
- `ios-app`: the Archive tab.

## Impact

- `crates/pi-remote-protocol` (envelope, version, README, generated Swift and TypeScript), `crates/pi-remote-core/src/archive_list.rs`, `crates/pi-remote-node/examples/fake_desktop.rs`.
- `apps/desktop/electron/remote/phone-archive.ts`, `phone-view.ts`; `apps/desktop/contracts/task-report.ts` (`taskReportSummary`).
- `apps/ios/Pi/Views/ArchiveTab.swift`, `RootView.swift`.
