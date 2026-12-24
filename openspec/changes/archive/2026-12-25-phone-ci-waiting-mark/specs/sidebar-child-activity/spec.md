## MODIFIED Requirements

### Requirement: Status marks follow a fixed priority

A row SHALL show one status mark, first match wins: question ("waiting"), own pause, own run, own gate wait, "[Ready]", nested run, nested gate wait, own CI ("ci"), own sleep ("sleeping"), nested CI, nested sleep, own failure, own unseen, else "none". "[Done]", "[Merged]" and "[Closed]" rows skip "waiting". Nested failed or unseen states SHALL NOT roll up. No other row element SHALL show a status spinner or dot.

#### Scenario: Priority between own and nested states

- **WHEN** the status logic is given each of these parent/child pairs: running parent with running child; running parent with waiting child; failed parent with running child; unseen parent with running child; idle parent with failed child; idle parent with unseen child
- **THEN** the parent's indicator is, in order: "running", "waiting", "running", "running", "none", "none"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "status mark priority with nested threads"`

#### Scenario: Rows without nested threads behave as before

- **WHEN** the existing sidebar model with a waiting, a running and an unseen top-level thread is built
- **THEN** their indicators are still "waiting", "running" and "unseen"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "a thread with an open question is marked as waiting, ahead of running"`

#### Scenario: A finished task's row is never marked waiting

- **WHEN** the status logic is given: an idle "[Done] Ship it" thread with its own open question; an idle "[Closed] Drop it" thread with its own open question; an unseen "[Closed] Drop it too" thread with its own open question; an idle "[Done] Parent" thread whose child has an open question; an idle "[Merged] Land it" thread with its own open question; an idle "[Merged] Parent" thread whose child has an open question; and an idle "[Monitor] Watch it" thread with its own open question
- **THEN** their indicators are, in order: "none", "none", "unseen", "none", "none", "none", "waiting"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "a finished task's row is never marked waiting"`

#### Scenario: A collapsed busy parent shows one mark on the real sidebar

- **WHEN** the desktop app shows an idle parent thread with a nested child, the parent's children are collapsed, and the child is running
- **THEN** the parent row contains exactly one `.session-row__status` element in total
- **AND** the parent row contains no `.session-row__workers` element
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity --grep "a collapsed busy parent shows one mark"`

## ADDED Requirements

### Requirement: A sleeping thread shows a sleep mark, or the CI ring while its task waits on CI

A thread SHALL be sleeping while an active existing-thread scheduled task with a next run targets it; it wakes at the earliest such run. A sleeping thread whose task lead's title carries "[CI]" SHALL count as own CI. `quietMark(entry)` SHALL give the kind, the source and the wake time. Titles SHALL give the wake time as the local short time, with the date when it is not today. The sleep mark SHALL be a muted moon, fainter when rolled up. Task pills SHALL show their thread's own mark.

#### Scenario: Quiet mark priority

- **WHEN** the sidebar model is built from a state with these threads, where "task A" is a task worktree with lead LA titled "[CI] Ship it" and lead LB titled "[Merge] Tidy it", and "active task" means an active interval scheduled task on that thread with `nextRunAt` "2026-12-24T14:30:00.000Z": P idle with an active task; P2 idle with a paused task; P3 idle with a completed task; P4 idle with an active new-thread task in its workspace; P5 running with an active task; P6 idle with an active task and an open question; P7 failed with an active task; P8 unseen with an active task; P9 idle with an active task and its own pause state "paused"; P10 idle with an active task and its own pause state "pausing"; P11 idle with an active task and `turnWait` "slot"; P12 idle with an active task and `turnWait` "load"; P13 titled "[Ready] Ship it", idle with an active task; P14 idle with an active task and a nested idle child titled "[CI] Fix it"; P15 idle with an active task and a nested idle child with `turnWait` "slot"; P16 idle with an active task and a nested idle child with `turnWait` "load"; P17 titled "[CI] Hold it", idle with a nested idle child with `turnWait` "slot"; BA, the babysitter child of LA, idle with an active task; IA, the implementer child of LA, idle with no task; BB, the babysitter child of LB, idle with an active task; and IB, the implementer child of LB, running
- **THEN** the indicators are: P "sleeping", P2 "none", P3 "none", P4 "none", P5 "running", P6 "waiting", P7 "sleeping", P8 "sleeping", P9 "user-paused", P10 "pausing", P11 "slot", P12 "paused", P13 "ready", P14 "sleeping", P15 "slot", P16 "paused", P17 "slot", BA "ci", IA "none", LA "ci", BB "sleeping", LB "running"
- **AND** `quietMark` is: P sleeping own with wake time "2026-12-24T14:30:00.000Z"; BA ci own with that wake time; LA ci own with no wake time; P14 sleeping own; IA undefined; P5, P9, P11 and P13 undefined
- **WHEN** IB is idle instead and has its own active interval scheduled task with `nextRunAt` "2026-12-24T16:00:00.000Z"
- **THEN** LB's indicator is "sleeping" and its `quietMark` is sleeping rolled-up with the earliest wake time, "2026-12-24T14:30:00.000Z"
- **WHEN** the model is built again with the previous model, from the same workspace and session record objects, and only P's scheduled task is paused
- **THEN** P's indicator is "none"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "quiet mark priority"`

#### Scenario: Quiet mark titles say when the thread wakes

- **WHEN** `quietMarkTitle` gets the locale "en-GB", the time zone "UTC" and now "2026-12-24T09:00:00.000Z", for: sleeping own waking "2026-12-24T14:30:00.000Z"; sleeping own waking "2026-12-26T14:30:00.000Z"; ci own waking "2026-12-24T14:30:00.000Z"; ci own with no wake time; ci rolled-up; sleeping rolled-up waking "2026-12-24T14:30:00.000Z"
- **THEN** the titles are, in order: "Sleeping - wakes 14:30"; "Sleeping - wakes 26 Dec, 14:30"; "Waiting for CI checks - next check 14:30"; "Waiting for CI checks"; "A child thread is waiting for CI checks"; "A child thread is sleeping - wakes 14:30"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "quiet mark titles say when the thread wakes"`

#### Scenario: A babysitter's CI ring and moon on the real sidebar and pills

- **WHEN** the desktop app runs a task lead in a task worktree with a babysitter child ("Role: babysitter"), and the test creates an active interval scheduled task (every 10 minutes) on the babysitter through `piApp.createScheduledTask`
- **THEN** the "PR Babysitter" pill has `data-indicator="sleeping"` and one visible `.task-pill__status--sleeping` element whose `title` starts with "Sleeping - wakes "
- **AND** the lead's sidebar row has `data-sidebar-indicator="sleeping"` and one visible `.session-row__status--sleeping` element with the class `session-row__status--rolled-up` and a `title` that starts with "A child thread is sleeping - wakes "
- **WHEN** the test renames the lead to "[CI] Ship it" through `piApp.renameSession`
- **THEN** the "PR Babysitter" pill has `data-indicator="ci"` and a `.task-pill__status--ci` element whose `title` starts with "Waiting for CI checks - next check "
- **AND** the "Lead" pill has `data-indicator="ci"` and a `.task-pill__status--ci` element titled "Waiting for CI checks", and the lead row has `data-sidebar-indicator="ci"` and `data-ci-source="own"`
- **AND** a `.task-pill__status--ci` element has the computed `border-top-style` "dashed"
- **WHEN** the test pauses the scheduled task through `piApp.updateScheduledTask`
- **THEN** the "PR Babysitter" pill has `data-indicator="none"` and the lead row still has `data-sidebar-indicator="ci"`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:task-pills --grep "a babysitter shows the CI ring and the moon"`
