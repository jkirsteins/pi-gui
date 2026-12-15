## MODIFIED Requirements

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
