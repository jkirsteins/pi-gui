## MODIFIED Requirements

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

## ADDED Requirements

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
