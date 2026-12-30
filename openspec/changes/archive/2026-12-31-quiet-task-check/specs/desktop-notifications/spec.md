## ADDED Requirements

### Requirement: A stalled task notifies once

When the silence watch reports a stalled task, the app SHALL send one notification whose text starts with "Task stalled" and says which work is silent and for how long. Its target SHALL be the task's lead, or for a workflow subtask the workflow thread. It SHALL NOT be sent when the user is viewing the target, when the target is muted, or when notifications for background failures are off.

#### Scenario: The stalled notification goes to the thread the user can write in

- **WHEN** the notifier is told that a worker of the regular lead A is stalled, and that a workflow subtask with the muted lead L is stalled, whose workflow thread is F; and then the first again while the user views A, again while A is muted, and again with notifications for background failures off
- **THEN** the desktop and the phone each get exactly two notifications, the first for thread A and the second for thread F, and both texts start with "Task stalled"
