## Why

Two waits are invisible today. First, the iOS thread list does not show the desktop's CI ring (PR #229), so from the phone the user cannot tell that a task just waits on CI. Second, a thread that sleeps between scheduled wake-ups looks idle on both apps. The PR Babysitter does this: it wakes every 10 minutes through an interval scheduled task on its own thread. Its job is to get the pull request merged, so its wait on CI must show.

## What Changes

- A thread is **sleeping** when an active scheduled task targets it and has a next run. It gets a new muted moon mark: "Sleeping - wakes <time>".
- A sleeping thread whose task waits on CI (its task lead's title carries "[CI]") gets the CI ring instead: "Waiting for CI checks - next check <time>".
- A lead waiting on CI keeps the approved ring: "Waiting for CI checks".
- Priority: needs you, pause, own run, gate waits and Ready win over both marks. Nested running also wins. Both marks win over failed and unseen. CI wins over sleep. Own marks come before nested marks.
- A parent row shows a child's ring or moon muted. On the desktop this covers a lead row over its babysitter. On the phone it covers lead rows and epic workflow rows.
- The marks show on desktop sidebar rows, desktop task pills, phone rows and phone pills.
- The protocol gets one optional `quiet_mark` on `ThreadSummary` and `TaskThread`: kind (`ci` or `sleeping`), `rolled_up`, and `wakes_at`. Older phones ignore it.
- The phone core maps it into four new indicators. iOS draws the ring and the moon, with VoiceOver labels. The demo gets rows and pills of each kind.

Not changing: the desktop's existing rule for the "[CI]" lead and its look, and the scheduled-task feature itself.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `sidebar-child-activity`: the priority list gains the sleep mark and the sleeping-worker CI case. A new requirement covers sleeping threads, their titles and the task pills.
- `desktop-remote-api`: thread summaries and pills carry `quiet_mark`.
- `remote-protocol`: `ThreadSummary` and `TaskThread` have the optional `quiet_mark`.
- `remote-client-core`: rows and pills get the quiet marks.
- `ios-app`: rows and pills draw the ring and the moon with their labels.

## Impact

- Desktop: `apps/desktop/contracts/thread-groups.ts` (entry fields, `threadIndicator`, `quietMark`, `sameEntry`), a new `apps/desktop/contracts/quiet-mark-title.ts`, `apps/desktop/src/features/threads/sidebar.tsx`, `apps/desktop/src/features/conversation/task-pills.tsx`, `apps/desktop/src/ui/icons.tsx`, `sidebar.css`, `main.css`, `apps/desktop/electron/remote/phone-projection.ts`, and their tests.
- Protocol: `crates/pi-remote-protocol/src/envelope.rs`, `lib.rs`, the generated TypeScript and Swift, the protocol tests.
- Core: `crates/pi-remote-core/src/mirror.rs`, `view.rs`, `demo.rs`, and tests that build summaries or pills.
- iOS: `ThreadRowView.swift`, `TaskPillRow.swift`, a new `QuietMarkText.swift`, `project.yml`, and new UI tests.
- The desktop needs a rebuild and restart after the merge. The phone needs the TestFlight build that Xcode Cloud makes on every push to `jk`.
