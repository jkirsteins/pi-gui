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

A row SHALL show exactly one status mark, first match wins: question ("waiting"), own pause ("pausing"/"user-paused"), own run ("running"), own gate wait ("paused"/"slot"), "[Ready]" ("ready"), nested run, nested gate wait, own "[CI]" ("ci"), nested "[CI]" ("ci"), own failure ("failed"), own unseen ("unseen"), else "none". "[Done]", "[Merged]" and "[Closed]" rows skip "waiting". Nested failed or unseen states SHALL NOT roll up. No other row element SHALL show a status spinner or dot.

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
