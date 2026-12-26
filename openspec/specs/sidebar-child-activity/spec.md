# sidebar-child-activity Specification

## Purpose

Defines how a parent thread's sidebar row reflects the running and waiting state of the threads nested under it, so a busy or blocked task is visible even when its own session is idle or its children are collapsed.

## Requirements

### Requirement: A parent row shows when a nested thread is waiting for the user

When any thread nested under a row (at any depth) has a question open for the user, the sidebar SHALL show the existing "waiting for your answer" mark on that row (`data-sidebar-indicator="waiting"`), whether its children are expanded or collapsed.

#### Scenario: A waiting child marks its parent as waiting on the real sidebar

- **WHEN** the desktop app shows an idle parent thread with a nested child, and the child opens a question card
- **THEN** both the child row and the parent row have `data-sidebar-indicator="waiting"`, the parent keeps it after its children are collapsed, and the parent loses it once the question is answered
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity --grep "a waiting child marks its parent as waiting"`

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

### Requirement: A row's running spinner rolls up from nested threads

When a thread or any thread nested under its row (at any depth) is running, and no higher-priority mark applies (see "Status marks follow a fixed priority"), the sidebar SHALL show the normal running spinner on that row (`data-sidebar-indicator="running"`), expanded or collapsed. Lead and worker activity SHALL look the same. Archived or pinned children SHALL NOT roll up.

#### Scenario: Idle parent with a running child, in the status logic

- **WHEN** the sidebar model holds an idle parent with one idle child and one running child
- **THEN** the parent's indicator is "running", the running child's indicator is "running", and the idle child's indicator is "none"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "idle parent shows running while a child runs"`

#### Scenario: A running grandchild rolls up to every ancestor

- **WHEN** the sidebar model holds an idle parent, its idle child, and that child's running child
- **THEN** both the parent and the middle child have the indicator "running"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "running grandchild rolls up to every ancestor"`

#### Scenario: Archived or pinned children do not roll up

- **WHEN** the sidebar model holds an idle parent linked to a running archived child and a running pinned child, and no other children
- **THEN** the parent's indicator is "none"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "archived or pinned children do not roll up"`

#### Scenario: The spinner appears, survives collapsing, and clears on the real sidebar

- **WHEN** the desktop app shows an idle parent thread with a nested child, the child starts a run, the parent's children are collapsed, and then the child's run completes
- **THEN** while the child runs the parent row has `data-sidebar-indicator="running"` and exactly one `.session-row__status--running` element, inside its `.session-row__leading` slot, both before and after collapsing
- **AND** once the child's run completes the parent row has `data-sidebar-indicator="none"` and no `.session-row__status--running` element
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity --grep "parent shows the running spinner while a child runs"`

#### Scenario: Lead and worker spinners look the same

- **WHEN** the desktop app shows an expanded idle parent whose child is running
- **THEN** the parent's and the child's `.session-row__status--running` elements have the same computed `border-top-color`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity --grep "lead and worker spinners look the same"`

#### Scenario: No separate children-working mark remains

- **WHEN** the desktop source is searched for the old indicator value
- **THEN** the string `children-running` appears nowhere under `apps/desktop/src`
- **Verified by:** `sh -c '! grep -rn "children-running" apps/desktop/src'`

### Requirement: A merge-ready lead shows a ready mark

When a thread's title carries the "[Ready]" stage tag, the sidebar SHALL show a "ready" mark in the row's status slot (`data-sidebar-indicator="ready"`) unless a higher-priority mark applies. The mark SHALL be a static check icon, not an animated spinner and not a plain dot, so it reads differently from running, waiting and unseen.

#### Scenario: A merge-ready lead shows the ready mark on the real sidebar

- **WHEN** the desktop app shows an idle thread titled "[Ready] Ship it" with a nested child, and then the child starts a run
- **THEN** before and during the child's run the lead row has `data-sidebar-indicator="ready"` and exactly one `.session-row__status--ready` element, inside its `.session-row__leading` slot
- **AND** that element contains an `svg` and its computed `animation-name` is `none`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity --grep "a merge-ready lead shows the ready mark"`

#### Scenario: Ready mark priority

- **WHEN** the status logic is given each of these "[Ready]" parents: idle with no children; idle with a running child; running itself; idle with a waiting child; failed; with an unseen update
- **THEN** the parent's indicator is, in order: "ready", "ready", "running", "waiting", "ready", "ready"
- **AND** an idle "[Monitor]" parent with no children has the indicator "none"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "ready mark priority"`

### Requirement: A nested turn-gate wait rolls up to the parent row

When any thread nested under a row (at any depth) waits at the turn gate, and no higher-priority mark applies (see "Status marks follow a fixed priority"), the sidebar SHALL show the slot mark on that row (`data-sidebar-indicator="slot"`), expanded or collapsed. If any such nested thread waits because of high load, the row SHALL show the paused mark (`data-sidebar-indicator="paused"`) instead.

#### Scenario: Nested turn-gate waits in the status logic

- **WHEN** the status logic is given each of these cases: an idle parent with a child waiting for a slot; an idle parent with a child paused for load; an idle parent with one child waiting for a slot and one paused for load; an idle parent whose idle child has a child waiting for a slot; a running parent with a child waiting for a slot; an idle parent with one child waiting for a slot and one running child; an idle parent with one child waiting for a slot and one child with an open question; a parent that itself waits for a slot with a child paused for load; an idle "[Ready] Parent" with a child waiting for a slot; a failed parent with a child waiting for a slot; a parent with an unseen update and a child waiting for a slot
- **THEN** the parent's indicator is, in order: "slot", "paused", "paused", "slot" (and the middle child's is "slot" too), "running", "running", "waiting", "slot", "ready", "slot", "slot"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "nested turn-gate waits mark the parent"`

### Requirement: A nested wait mark says that a child waits

When a row shows the slot or paused mark and the row itself does not wait at the turn gate, the mark's tooltip SHALL be "A child thread is waiting for a free slot" or "A child thread is paused - high load". A row that waits itself keeps the tooltips "Waiting for a free slot" and "Paused - high load".

#### Scenario: A parent shows its queued child's mark on the real sidebar

- **WHEN** the limit is 1, thread A's own turn has ended, A's child created with `create_child_thread` still waits for a slot, and thread C's held reply uses the slot
- **THEN** the A row has `data-sidebar-indicator="slot"`, exactly one element titled "A child thread is waiting for a free slot" and no element titled "Waiting for a free slot", and its `.session-row__status--slot` mark is titled "A child thread is waiting for a free slot" and is the element `document.elementFromPoint()` returns at the mark's center, both before and after its children are expanded
- **AND** the child row has `data-sidebar-indicator="slot"`, and its `.session-row__status--slot` mark is titled "Waiting for a free slot" and is the element `document.elementFromPoint()` returns at the mark's center
- **AND** after C's reply is released and the child gets its reply, the A row no longer has `data-sidebar-indicator="slot"`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/turn-gate.spec.ts -g "a parent shows its queued child's mark"`

#### Scenario: A parent shows its child's high-load pause on the real sidebar

- **WHEN** load pause is on, the test feeds a high machine load reading, thread C's reply is held open so one turn runs and the load floor of 1 starts nothing, thread A's own turn has ended, and A's child created with `create_child_thread` with a "Role: reviewer" brief waits for load
- **THEN** the A row has `data-sidebar-indicator="paused"`, exactly one element titled "A child thread is paused - high load" and no element titled "Paused - high load", and its `.session-row__status--paused` mark is titled "A child thread is paused - high load" and is the element `document.elementFromPoint()` returns at the mark's center
- **AND** after the test feeds low load readings and the child gets its reply, the A row no longer has `data-sidebar-indicator="paused"`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/turn-gate.spec.ts -g "a parent shows its child's high-load pause"`

### Requirement: A task waiting on CI shows a CI mark

When a thread's title carries the "[CI]" tag and no higher-priority mark applies, the sidebar SHALL show a "ci" mark in the row's status slot, titled "Waiting for CI checks". The mark SHALL match the running spinner's size and place, SHALL be a dashed ring, and SHALL NOT use the spinner's animation. When only a thread nested under a row has the tag, the row SHALL show the mark muted, titled "A child thread is waiting for CI checks".

#### Scenario: CI mark priority

- **WHEN** the status logic is given each of these cases: an idle "[CI] Ship it" thread; a running "[CI] Ship it" thread; an idle "[CI] Ship it" thread with a running child; an idle "[CI] Ship it" thread with a child that has an open question; an idle "[CI] Ship it" thread with a child waiting for a slot; a "[CI] Ship it" thread that itself waits for a slot; a "[CI] Ship it" thread whose own pause state is "paused"; a "[CI] Ship it" thread whose own pause state is "pausing"; a failed "[CI] Ship it" thread; a "[CI] Ship it" thread with an unseen update; an idle "Epic" parent whose child is an idle "[CI] Ship it"; an idle "Epic" parent whose child is "[CI] Ship it" and whose other child is running; an idle "[Ready] Ship it" parent with an idle "[CI] Fix it" child; an idle "[Merge] Ship it" thread
- **THEN** the indicators are, in order: "ci", "running", "running", "waiting", "slot", "slot", "user-paused", "pausing", "ci", "ci", "ci", "running", "ready", "none"
- **AND** `ciSource` is "own" for the first case, "rolled-up" for the eleventh case, and undefined for the second and the last
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "ci mark priority"`

#### Scenario: The CI mark on the real sidebar

- **WHEN** the desktop app shows an idle parent thread "Epic" with an expanded nested idle child "[CI] Ship it", then the child starts a run, then the run completes
- **THEN** before the run the child row has `data-sidebar-indicator="ci"` and `data-ci-source="own"`, and exactly one `.session-row__leading .session-row__status--ci` element whose `title` is "Waiting for CI checks", whose computed `border-top-style` is "dashed" and whose computed `animation-name` is "session-row-ci-pulse"
- **AND** before the run the parent row has `data-sidebar-indicator="ci"` and `data-ci-source="rolled-up"`, and its `.session-row__status--ci` element has the class `session-row__status--rolled-up`, the `title` "A child thread is waiting for CI checks", and a computed `border-top-color` equal to the resolved `--status-running-muted`
- **AND** during the run both rows have `data-sidebar-indicator="running"`, and the child's `.session-row__status--running` element has the same computed width and height as its CI mark had, and an `animation-name` other than "session-row-ci-pulse"
- **AND** after the run both rows have `data-sidebar-indicator="ci"` again
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity --grep "a lead waiting on CI shows the CI mark"`

#### Scenario: The real lifecycle plugin drives the CI mark

- **WHEN** the desktop app runs a lead thread in a task worktree whose task state is in the monitor stage, with a fake `gh` first on `PATH` that prints an open, ready-for-review, mergeable pull request #21 whose checks come from a file the test controls; the checks are first one in-progress check run, the lead's turn settles; then one failed check run and the user sends a message; then one successful check run and the user sends a message
- **THEN** after the first turn the lead row has `data-sidebar-indicator="ci"`, a `.session-row__status--ci` element titled "Waiting for CI checks", and a stage badge reading "Merge"
- **AND** after the second turn the row has no `.session-row__status--ci` element, its indicator is "none", and its stage badge reads "Merge"
- **AND** after the third turn the row has no `.session-row__status--ci` element and its stage badge reads "Ready"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-ci-mark --grep "the lifecycle plugin drives the CI mark"`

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

### Requirement: The rolled-up workers text names who is working

For a row with a rolled-up running mark, `rolledUpWorkers` SHALL name the running threads at any depth under it, joined by `, `: on a workflow row the backlog IDs of running subtasks in numeric-aware order, then each running worker role once in `WORKER_ROLES` order, then the other running threads as `1 helper` or `<n> helpers`.

#### Scenario: Roles in fixed order, then a helper count, from any depth

- **WHEN** the sidebar model is built for an idle lead in a workspace with `kind: "worktree"` and `usesOpenSpec: true`, whose child links in the same workspace are: two implementers (`role: "implementer"`), a reviewer, a designer, a babysitter, a helper H1 (no `role`), a helper H2 under H1, and a helper H3, in four cases: (a) both implementers, the reviewer, H2 and H3 run, and H1 and the designer are idle; (b) only H2 runs; (c) only the babysitter and the designer run; (d) the babysitter, the reviewer, one implementer and the designer run, and no helper runs
- **THEN** `rolledUpWorkers` of the lead's entry is, in order: "Implementer, Reviewer, 2 helpers", "1 helper", "Designer, PR Babysitter", "Designer, Implementer, Reviewer, PR Babysitter"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "rolled-up workers name roles in order, then count helpers"`

#### Scenario: A workflow row names its running subtasks by backlog ID

- **WHEN** the sidebar model is built for an idle workflow thread with four subtask leads, in node order: TASK-14 (the lead runs), TASK-12 (the lead is idle and its implementer runs), TASK-13 (nothing runs), TASK-9 (the lead runs)
- **THEN** `rolledUpWorkers` of the workflow row's entry is "TASK-9, TASK-12, TASK-14"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "a workflow row names its running subtasks by backlog id"`

### Requirement: The rolled-up workers text sits on the subtitle line

The row SHALL show the text in a `.session-row__running-workers` element on its first subtitle line (workflow progress, else backlog task ID, else project label), after ` - `. A row with none of these lines SHALL show the text as its own subtitle line. The row SHALL show no text when its own thread runs or when no thread under it runs.

#### Scenario: A parent names its running workers on its backlog line, on the real sidebar

- **WHEN** the desktop app shows a collapsed idle parent titled "[Build] TASK-77: Lead task" in a project with a backlog, so its ID is the "Open TASK-77 in Backlog" button, with an implementer child (brief `Role: implementer | Effort: medium | Task: Lead task`), a helper child, and a helper grandchild under that helper, and the implementer, the helper and the grandchild start runs
- **THEN** the parent row's `.session-row__running-workers` element has the text "Implementer, 2 helpers", and the parent row's `.session-row__subtitle` element has the text "TASK-77 - Implementer, 2 helpers"
- **AND** the top of `.session-row__running-workers` is within 1px of the top of the "Open TASK-77 in Backlog" button, its left edge is at or right of the button's right edge, its right edge is at or left of the right edge of `.session-row__select`, and the parent row's height is within 0.5px of its height before the runs started
- **AND** when the parent itself then starts a run, the parent row has `data-running-source="own"` and no `.session-row__running-workers` element
- **AND** when the parent's run and the three child runs complete, the parent row has `data-sidebar-indicator="none"` and no `.session-row__running-workers` element
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity --grep "a parent names its running workers on its backlog line"`

#### Scenario: A row with no subtitle line gets the text as its own line, on the real sidebar

- **WHEN** the user picks Customize Sidebar > Grouping > Workspace, and the desktop app shows, in its project folder list, a collapsed idle parent titled "Lead task" (no backlog task ID, no workflow) with one plain child (no role), and the child starts a run
- **THEN** the parent row has exactly one `.session-row__subtitle` element, with the text "1 helper" and no " - ", and its `.session-row__running-workers` element has the text "1 helper"
- **AND** the top of `.session-row__subtitle` is at or below the bottom of `.session-row__title`, and the parent row is taller than before the run started
- **AND** when the child's run completes, the parent row has no `.session-row__subtitle` and no `.session-row__running-workers` element, and its height is within 0.5px of its height before the run started
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity --grep "a row with no subtitle line gets the text as its own line"`

#### Scenario: A pinned parent names its running workers on its project label line, on the real sidebar

- **WHEN** the desktop app shows the same parent and plain child, the user pins the parent with the Pin button on its sidebar row, so it shows in the Pinned list with its project label, and the child starts a run
- **THEN** the pinned parent row's `.session-row__running-workers` element has the text "1 helper", and its `.session-row__subtitle` element has the text `<label> - 1 helper`, where `<label>` is the text of its `.session-row__context` element
- **AND** the top of `.session-row__running-workers` is within 1px of the top of `.session-row__context`, and the pinned row's height is within 0.5px of its height before the run started
- **AND** when the child's run completes, the pinned row has no `.session-row__running-workers` element and its `.session-row__subtitle` text equals its `.session-row__context` text
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity --grep "a pinned parent names its running workers on its project label line"`

#### Scenario: A workflow row names its running subtasks on its progress line, on the real sidebar

- **WHEN** the desktop app shows an idle workflow thread with two running subtasks, TASK-12 and TASK-14, whose leads start runs
- **THEN** the workflow row's `.session-row__running-workers` element has the text "TASK-12, TASK-14", its `workflow-progress` element keeps the text "0 of 2 merged - 2 running", and the top of `.session-row__running-workers` is within 1px of the top of the `workflow-progress` element
- **AND** when the TASK-12 lead's run completes, the text is "TASK-14"
- **AND** when the TASK-14 lead's run completes, the workflow row has no `.session-row__running-workers` element
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity --grep "a workflow row names its running subtasks on its progress line"`
