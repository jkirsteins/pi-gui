## ADDED Requirements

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

- **WHEN** load pause is on, the test feeds a high machine load reading, thread A's own turn has ended, and A's child created with `create_child_thread` with a "Role: reviewer" brief waits for load
- **THEN** the A row has `data-sidebar-indicator="paused"`, exactly one element titled "A child thread is paused - high load" and no element titled "Paused - high load", and its `.session-row__status--paused` mark is titled "A child thread is paused - high load" and is the element `document.elementFromPoint()` returns at the mark's center
- **AND** after the test feeds low load readings and the child gets its reply, the A row no longer has `data-sidebar-indicator="paused"`
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/turn-gate.spec.ts -g "a parent shows its child's high-load pause"`

## MODIFIED Requirements

### Requirement: Status marks follow a fixed priority

A row SHALL show exactly one status mark, first match wins: own or nested question ("waiting"), own run ("running"), own gate wait ("paused" or "slot"), a "[Ready]" title ("ready"), nested run ("running"), nested gate wait ("paused" or "slot"), own failure ("failed"), own unseen update ("unseen"), else "none". "[Done]", "[Merged]" and "[Closed]" rows skip "waiting". Nested failed or unseen states SHALL NOT roll up. No other row element SHALL show a status spinner or dot.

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
