## ADDED Requirements

### Requirement: Thread summaries and pills carry the sidebar's quiet mark

`projectThreads` SHALL set `quiet_mark` on a row from `quietMark(entry)`: the kind, `rolled_up` for the rolled-up source, and `wakes_at` when the mark has a wake time. It SHALL leave the field out when there is no mark. `task_threads` pills and the "Workflow" pill SHALL use the thread's own mark. Workflow subtask-lead pills SHALL use the lead's mark with its children. Thread-start rows SHALL not get the field.

#### Scenario: Only rows that show a quiet mark carry quiet_mark

- **WHEN** the desktop state holds, in one project: a thread L titled "[CI] Add search"; a thread M titled "[Merge] Add tags"; a thread R titled "[CI] Add maps" that is running; a thread Q titled "[CI] Add charts" with an open ask-user question; a workflow thread F titled "Run epic" whose workflow node TASK-9.1 has the lead S1 titled "[CI] Subtask one", in a worktree of that project; a thread P with an active interval scheduled task whose `nextRunAt` is "2026-12-24T14:30:00.000Z"; a thread P2 with a paused scheduled task; and threads P3, P4 and P5, each with an active interval scheduled task, where P3's own pause state is "paused", P4 has `turnWait` "slot", and P5 is titled "[Ready] Ship it"
- **AND** `projectThreads` runs on that state
- **THEN** L and S1 have `quiet_mark` `{"kind":"ci"}`, F has `{"kind":"ci","rolled_up":true}`, and P has `{"kind":"sleeping","wakes_at":"2026-12-24T14:30:00.000Z"}`
- **AND** in F's `workflow_threads` the S1 pill has `quiet_mark` `{"kind":"ci"}` and the F "Workflow" pill has no `quiet_mark` key
- **AND** M, R, Q, P2, P3, P4 and P5 have no `quiet_mark` key. The phone gets no pause or gate-wait facts, so the desktop resolves those marks by leaving the field out
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "only rows that show a quiet mark carry quiet_mark"`

#### Scenario: A lead row and its pills carry the babysitter's marks

- **WHEN** the desktop state holds a task worktree with the lead T titled "[Merge] Tidy it" and its babysitter child BT, and a second task worktree with the lead C titled "[CI] Ship it" and its babysitter child BC, and each babysitter has an active interval scheduled task whose `nextRunAt` is "2026-12-24T14:30:00.000Z"
- **AND** `projectThreads` runs on that state
- **THEN** T has `quiet_mark` `{"kind":"sleeping","rolled_up":true,"wakes_at":"2026-12-24T14:30:00.000Z"}`, and in T's `task_threads` the BT pill has `{"kind":"sleeping","wakes_at":"2026-12-24T14:30:00.000Z"}` and the T pill has no `quiet_mark` key
- **AND** C has `quiet_mark` `{"kind":"ci"}`, and in C's `task_threads` the C pill has `{"kind":"ci"}` and the BC pill has `{"kind":"ci","wakes_at":"2026-12-24T14:30:00.000Z"}`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "a lead row and its pills carry the babysitter's marks"`
