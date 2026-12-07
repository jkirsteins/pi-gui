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

A row SHALL show exactly one status mark, first match wins: an own or nested open question ("waiting"), its own run ("running"), a "[Ready]" title ("ready"), a nested run ("running"), its own failure ("failed"), its own unseen update ("unseen"), else "none". Rows titled "[Done]", "[Merged]" or "[Closed]" skip "waiting". Nested failed or unseen states SHALL NOT roll up. No other element in the row SHALL show a status spinner or dot.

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
