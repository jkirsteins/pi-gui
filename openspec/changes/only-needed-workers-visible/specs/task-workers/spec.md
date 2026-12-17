## MODIFIED Requirements

### Requirement: A second thread for a role is refused

A `create_child_thread` call whose brief names a worker role the task already has SHALL be blocked, whichever thread of the task makes it. The one exception is an implementer brief in stage review, which the requirement "A review fix round gets a fresh implementer" covers. The block reason SHALL name the existing thread's session id and tell the caller to use `send_message_to_thread` instead. Roles SHALL be counted independently.

#### Scenario: Second brief for the same role

- **WHEN** the task is in stage build, has a recorded implementer, and the lead calls `create_child_thread` with another implementer brief
- **THEN** the call is blocked, and the reason contains the recorded implementer's session id and `send_message_to_thread`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "a second brief for a role the task already has is blocked and names the existing thread"`

#### Scenario: Different roles are independent

- **WHEN** the task has a recorded implementer and the lead calls `create_child_thread` with a reviewer brief and then a babysitter brief
- **THEN** both calls are allowed and the record holds one implementer, one reviewer and one babysitter
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "different roles each get their own thread"`

#### Scenario: The rule holds across parents

- **WHEN** the lead has created the task's implementer and a babysitter thread in the same worktree calls `create_child_thread` with an implementer brief
- **THEN** the babysitter's call is blocked and the reason names the lead's implementer session id
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "a babysitter cannot start a second implementer"`

#### Scenario: Parallel calls in one turn

- **WHEN** one thread makes two `create_child_thread` calls with implementer briefs, and the second call is checked before the first returns
- **THEN** the second call is blocked, and only one implementer is recorded
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "two create calls for one role in one turn create one thread"`

#### Scenario: Replaying the 2026-12-06 sequence

- **WHEN** the lead creates an implementer, then after each of three implementer reports (with scenarios added to the change twice in between) calls `create_child_thread` with another implementer brief
- **THEN** every call after the first is blocked, and exactly one implementer is recorded at the end
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-workers.test.ts "replaying the Sidebar hierarchy sequence creates one implementer"`

## ADDED Requirements

### Requirement: A helper is archived once it has reported

In a task worktree, pi-gui SHALL archive a helper (a child started without a brief) as soon as its run has ended and its report is in its parent's transcript. The report is the helper's own message to its parent, or pi-gui's run-ended notice with any status. The parent's run on the report SHALL NOT delay the archive. A briefed worker, and a child thread outside a task worktree, SHALL NOT be archived this way.

#### Scenario: A helper is archived after its report and a worker is not

- **WHEN** in a task worktree the lead's model calls `create_child_thread` with the prompt "Research R1", and in a later turn with an implementer brief; the helper's run ends with the plain reply "Helper findings 4F"; the implementer's run ends with a plain reply; and the scripted model holds its answer to the lead's run on the helper's notice until the test releases it
- **THEN** while the lead's run on the helper's notice still waits for the model, the lead's transcript holds that notice with "Helper findings 4F" and the helper is archived
- **AND** 5 seconds after the implementer's notice is in the lead's transcript, the implementer is not archived
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/worker-auto-archive.spec.ts -g "a helper is archived once its report reaches the lead and a worker is not"`

#### Scenario: A failed or stopped helper is archived after its notice

- **WHEN** in a task worktree the lead's model starts a helper whose model request is answered with an HTTP 400 error, and then another helper whose model request never gets an answer and which the user stops
- **THEN** for each helper the lead's transcript gets its notice, with `Status: failed` for the first and `Status: stopped` for the second, and the helper is archived, and its archive time is not earlier than the time of its notice in the lead's transcript
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/worker-auto-archive.spec.ts -g "a failed or stopped helper is archived after its notice"`

#### Scenario: A child outside a lifecycle task stays

- **WHEN** in a git project with no OpenSpec and no task, a thread's model calls `create_child_thread` with the prompt "Research R2", and the child's run ends with a plain reply
- **THEN** 5 seconds after the child's notice is in the parent's transcript, the child is not archived
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/worker-auto-archive.spec.ts -g "a child outside a lifecycle task is not archived after it reports"`

### Requirement: Entering Merge archives the designer and the reviewer

When the lead's `set_stage` moves the task into stage monitor (shown as Merge), the plugin SHALL remove the designer and the reviewer from the worker record and ask pi-gui to archive each of them once it has reported, as for a helper. The implementer and the PR Babysitter SHALL stay recorded and unarchived. Because the designer and reviewer roles are then free, a later designer or reviewer brief SHALL be allowed.

#### Scenario: Merge archives the designer and the reviewer only

- **WHEN** a Plan task is in stage review with a clear review log, a pushed branch and a ready pull request; the lead has an idle designer, implementer, reviewer and PR Babysitter, all recorded in the worker record; and the lead's model calls `set_stage` with `stage: "monitor"` and a summary
- **THEN** within 10 seconds the designer and the reviewer are archived, the implementer and the PR Babysitter are not archived, and the worker record holds only the implementer and the PR Babysitter
- **AND** when the lead's model then calls `create_child_thread` with a designer brief, the call returns a new child thread
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/worker-auto-archive.spec.ts -g "entering Merge archives the designer and the reviewer and keeps the implementer and the babysitter"`

### Requirement: A review fix round gets a fresh implementer

In stage review, an implementer brief while the task has a recorded implementer SHALL run only after pi-gui has archived the recorded implementer. The new implementer then replaces it in the worker record. When the old implementer cannot be archived (it is still working, owes a notice, or is not the caller's direct child), the call SHALL be blocked with a reason that names its session id and says to wait for its report. At most one implementer of a task SHALL be unarchived at any time.

#### Scenario: An idle implementer is replaced for a fix round

- **WHEN** a Spec task is in stage review, the lead has an idle implementer recorded in the worker record, and the lead's model calls `create_child_thread` with `Role: implementer | Effort: medium | Task: Fix task` and the line "Review fix round 1."
- **THEN** the call returns a new child thread, the old implementer is archived, its archive time is not later than the new thread's creation time, the worker record holds the new implementer's session id, and exactly one of the lead's implementer threads is unarchived
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/worker-auto-archive.spec.ts -g "a fix round archives the idle implementer and starts a fresh one"`

#### Scenario: A busy implementer is not replaced

- **WHEN** a Spec task is in stage review, the lead's recorded implementer is mid-run waiting for a model reply that never comes, and the lead's model calls `create_child_thread` with an implementer brief
- **THEN** the call is blocked with a reason that contains the old implementer's session id and "Wait for its report", no new child thread is created, the old implementer is still running and not archived, and the worker record still holds it
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/worker-auto-archive.spec.ts -g "a fix round is refused while the implementer is still working"`
