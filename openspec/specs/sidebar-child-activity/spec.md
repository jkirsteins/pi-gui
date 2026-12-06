# sidebar-child-activity Specification

## Purpose

Defines how a parent thread's sidebar row reflects the running and waiting state of the threads nested under it, so a busy or blocked task is visible even when its own session is idle or its children are collapsed.

## Requirements

### Requirement: A parent row shows when a nested thread is running

When a thread's own session is not running and has no open question, and any thread nested under its row (at any depth) is running, the sidebar SHALL show a "children working" mark on the parent row (`data-sidebar-indicator="children-running"`). The mark SHALL look different from the normal running spinner. It SHALL be shown whether the parent's children are expanded or collapsed, and SHALL go away when no nested thread is running any more.

#### Scenario: Idle parent with a running child, in the status logic

- **WHEN** the sidebar model holds an idle parent with one idle child and one running child
- **THEN** the parent's indicator is "children-running", the running child's indicator is "running", and the idle child's indicator is "none"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "idle parent shows children-running while a child runs"`

#### Scenario: A running grandchild rolls up to every ancestor

- **WHEN** the sidebar model holds an idle parent, its idle child, and that child's running child
- **THEN** both the parent and the middle child have the indicator "children-running"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "running grandchild rolls up to every ancestor"`

#### Scenario: Archived or pinned children do not roll up

- **WHEN** the sidebar model holds an idle parent linked to a running archived child and a running pinned child, and no other children
- **THEN** the parent's indicator is "none"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "archived or pinned children do not roll up"`

#### Scenario: The mark appears, survives collapsing, and clears on the real sidebar

- **WHEN** the desktop app shows an idle parent thread with a nested child, the child starts a run, the parent's children are collapsed, and then the child's run completes
- **THEN** the parent row has `data-sidebar-indicator="children-running"` and one `.session-row__status--children-running` element while the child runs, keeps both after collapsing, and has neither once the child's run completes
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity --grep "parent shows children working while a child runs"`

#### Scenario: The children working mark looks different from the running spinner

- **WHEN** the desktop app shows a parent row with the "children working" mark and a running row with the normal running spinner
- **THEN** the computed `border-top-color` of `.session-row__status--children-running` differs from that of `.session-row__status--running`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity --grep "children working mark differs from the running spinner"`

### Requirement: A parent row shows when a nested thread is waiting for the user

When any thread nested under a row (at any depth) has a question open for the user, the sidebar SHALL show the existing "waiting for your answer" mark on that row (`data-sidebar-indicator="waiting"`), whether its children are expanded or collapsed.

#### Scenario: A waiting child marks its parent as waiting on the real sidebar

- **WHEN** the desktop app shows an idle parent thread with a nested child, and the child opens a question card
- **THEN** both the child row and the parent row have `data-sidebar-indicator="waiting"`, the parent keeps it after its children are collapsed, and the parent loses it once the question is answered
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity --grep "a waiting child marks its parent as waiting"`

### Requirement: Status marks follow a fixed priority

A row SHALL show exactly one status mark, chosen by this order, first match wins: its own open question ("waiting"), a nested thread's open question ("waiting"), its own run ("running"), a nested thread's run ("children-running"), its own failure ("failed"), its own unseen update ("unseen"), otherwise "none". A nested thread's failed or unseen state SHALL NOT roll up.

#### Scenario: Priority between own and nested states

- **WHEN** the status logic is given each of these parent/child pairs: running parent with running child; running parent with waiting child; failed parent with running child; unseen parent with running child; idle parent with failed child; idle parent with unseen child
- **THEN** the parent's indicator is, in order: "running", "waiting", "children-running", "children-running", "none", "none"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "status mark priority with nested threads"`

#### Scenario: Rows without nested threads behave as before

- **WHEN** the existing sidebar model with a waiting, a running and an unseen top-level thread is built
- **THEN** their indicators are still "waiting", "running" and "unseen"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "a thread with an open question is marked as waiting, ahead of running"`
