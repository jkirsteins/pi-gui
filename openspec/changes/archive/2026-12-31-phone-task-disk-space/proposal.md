## Why

The change `task-disk-space` shows a heavy task's disk space on its desktop sidebar row and in Settings. The phone shows nothing: its thread row has no task progress line, so the size never reaches it. The user asked for the phone part on 2026-12-31. No backlog task is linked.

## What Changes

- **The desktop sends the size.** A thread summary gets an optional `disk_size`, for example "38 GB". The desktop sets it for the owner thread of a task of 5 GB or more, the same rule as its own row.
- **No new protocol version.** The field is optional in both directions: a phone that does not know it skips it, and an older desktop sends none.
- **The phone row shows one more line under the title,** "38 GB on disk", only for such a task. The text is made in the shared core, as every row text.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `task-disk-space`: one new requirement.

## Impact

- `crates/pi-remote-protocol` (`ThreadSummary.disk_size`, the generated Swift and TypeScript types, the README), `crates/pi-remote-core` (`ThreadRow.disk_size`), `apps/desktop/electron/remote/phone-projection.ts`, `apps/desktop/contracts/desktop-state.ts` (`TaskProgressView.disk`), `apps/ios/Pi/Views/ThreadRowView.swift`.
- The phone needs a new app build to show the line. An older app keeps working and shows no size.
