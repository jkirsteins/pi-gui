# child-thread-control Specification

## Purpose

Gives a parent thread direct control over a child that must not keep working: stopping it outright, or getting an urgent message to it before its current run ends.

## Requirements

### Requirement: A parent can stop a running direct child

The system SHALL provide an agent tool `stop_child_thread` that takes a direct child's thread id and a reason. It SHALL end the child's run, close the child's open questions, drop its queued messages, and leave it idle, so that `archive_child_threads` can archive it in the same parent turn.

#### Scenario: Stop mid-tool-call, then archive

- **WHEN** a parent calls `stop_child_thread` for its child while the child is inside a tool call and has a queued follow-up, and then calls `archive_child_threads` for it in the same turn
- **THEN** the child's run ends, the queued follow-up is never delivered, the child is idle, and the archive call reports it archived rather than skipped
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/stop-child-thread.spec.ts -g "a parent stops a child mid-tool-call and then archives it"`

#### Scenario: Not a direct child

- **WHEN** a thread calls `stop_child_thread` with the id of a thread that is not its direct child (a grandchild, a sibling, or an unknown id)
- **THEN** the call fails with an error saying only direct child threads can be stopped, and that thread keeps running
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/stop-child-thread.spec.ts -g "stopping a thread that is not a direct child is refused"`

### Requirement: A stopped child's transcript says who stopped it

The system SHALL add a visible note to the stopped child's transcript naming the parent thread and the reason, without starting a new run in the child.

#### Scenario: Note in the child

- **WHEN** a parent stops its child with the reason "PR merged"
- **THEN** the child's transcript shows a note that its parent stopped it, with the parent's title and "PR merged", and the child stays idle
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/stop-child-thread.spec.ts -g "the stopped child's transcript says its parent stopped it"`

### Requirement: An urgent message reaches a running child before its run ends

The system SHALL accept `urgent: true` on `send_message_to_thread`. For a running recipient, the message SHALL be delivered after the recipient's current tool calls finish and before its next model call, instead of after its run ends.

#### Scenario: Urgent message to a busy child

- **WHEN** a parent sends an urgent message to a child whose run is inside a long tool call and would make further model calls afterwards
- **THEN** the child's next model call already includes the urgent message, before the child's run ends
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/stop-child-thread.spec.ts -g "an urgent message reaches a running child before its run ends"`
