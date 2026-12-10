---
id: TASK-257
title: A slash command sent while pi starts freezes other window actions
status: In Progress
assignee: []
created_date: '2026-12-09T09:16:48Z'
updated_date: '2026-12-10T14:04:55Z'
labels:
  - desktop
  - runtime
  - ux
dependencies: []
references:
  - apps/desktop/electron/conversation/app-store-composer.ts
  - https://github.com/jkirsteins/pi-gui/pull/49
parent_task_id: TASK-281
priority: high
type: bug
ordinal: 140
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Why: the user's base requirement is that the window never freezes, and a wait is fine only when it is shown. Found in the final review of TASK-147 (PR #49, round-3 confirmation at e7b17b03); the user chose to merge and fix it afterwards.

Round-3 fix G made a slash command sent while pi starts run once pi is ready. In `app-store-composer.ts` (around lines 513-517) every "/..." submit during startup goes through the window's serialized action queue (the thread's commands are not known yet), and the new wait for pi holds that queue. Reproduced in Electron: with the runtime start gate held, clicking thread B switched at once with no command pending; after sending /record-run in thread A, the click on B did nothing for 15 s, until the gate was released. No feedback, and the window stays stuck if pi never starts. It breaks the TASK-147 scenario "The window keeps reacting while a family waits".

Likely fix: the command waits for its thread's pi outside the shared action queue (or the queue entry only records the pending command), so other window actions continue. The command still runs exactly once when pi is ready.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 While a slash command waits for pi to start, switching threads, opening Settings and other window actions happen at once
- [ ] #2 The waiting command still runs exactly once when pi is ready, and its thread shows that pi is starting while it waits
- [ ] #3 A test with the runtime start gate held sends a slash command in one thread, switches to another thread, checks the switch is immediate, then releases the gate and checks the command ran once
<!-- AC:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
2026-12-10: Building the fix found a second, older freeze. Selecting a thread whose pi is starting loads its history inside the window action queue, so later actions such as opening Settings wait until pi starts. The user chose to keep this task to the slash-command fix and track that freeze in TASK-281.8. The new scenario opens Settings before it clicks the other thread. Acceptance criterion #1 (switching threads and other window actions happen at once while a command waits) is fully met only once TASK-281.8 lands.
<!-- SECTION:NOTES:END -->
