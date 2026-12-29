## MODIFIED Requirements

### Requirement: A parent can stop a running direct child

The system SHALL provide an agent tool `stop_child_thread` that takes a direct child's thread id and a reason. It SHALL end the child's run, close the child's open questions, drop its queued messages, and leave it idle, so that `archive_child_threads` can archive it in the same parent turn. When a run is stopped, the app SHALL hear that the thread is idle only after every update the stopped run sent before, so no older update shows the thread running again.

#### Scenario: Stop mid-tool-call, then archive

- **WHEN** a parent calls `stop_child_thread` for its child while the child is inside a tool call and has a queued follow-up, and then calls `archive_child_threads` for it in the same turn
- **THEN** the child's run ends, the queued follow-up is never delivered, the child is idle, and the archive call reports it archived rather than skipped
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/stop-child-thread.spec.ts -g "a parent stops a child mid-tool-call and then archives it" --repeat-each=5 --workers=3`

#### Scenario: Not a direct child

- **WHEN** a thread calls `stop_child_thread` with the id of a thread that is not its direct child (a grandchild, a sibling, or an unknown id)
- **THEN** the call fails with an error saying only direct child threads can be stopped, and that thread keeps running
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/stop-child-thread.spec.ts -g "stopping a thread that is not a direct child is refused"`

#### Scenario: A stopped run's earlier updates never reach the app after its idle update

- **WHEN** a driver session's run is streaming a reply, the app's listener holds one "running" update so the updates after it wait, the run is stopped, and the hold is released 50 ms later
- **THEN** the stop returns only after the app has received an "idle" update, and that is the last update it has received
- **AND** in the next 200 ms the app receives no "running" update after that first "idle" one
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter @pi-gui/pi-sdk-driver run build && node --test packages/pi-sdk-driver/test/stop-after-lagging-events.test.mts'`
