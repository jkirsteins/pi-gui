## MODIFIED Requirements

### Requirement: The snapshot lists projects and threads with the MVP fields

The projection SHALL come from the sidebar's model, `buildThreadSidebarModel(state)`. Each thread of its `recencyOrder` SHALL become a `ThreadSummary` with id `<workspaceId>:<sessionId>`, its folder as project, the title, lower-case stage and backlog task as `splitStageTitle` splits them, its status, and `needs_you` equal to the sidebar's waiting indicator. Projects SHALL be the folders that have a listed thread. Nothing else SHALL be projected, except the task fields.

#### Scenario: The projection lists projects and threads with the MVP fields

- **WHEN** the projection is built from a state with primary workspaces P1 and P2 in the sidebar order P2, P1, a worktree of P1 with one thread, a workspace P3 whose only thread is archived, and threads titled "[Review] TASK-360.5: Remote API", "Plain" and "[Done] TASK-9: Old", one running thread, one failed thread, one archived thread, one thread with an open select card, one thread whose child thread (by `childThreadLinks`) has an open card, a Done thread with an open card, and a workflow whose lead thread has an open approval card
- **THEN** the projects are P2 then P1, with their names, and P3 is not listed
- **AND** the worktree's thread has P1's id as `project_id`
- **AND** the threads are in the sidebar's recency order, the archived thread is not listed, and "[Review] TASK-360.5: Remote API" has title "Remote API", stage "review" and backlog task "TASK-360.5", "Plain" has neither stage nor backlog task, and the statuses are "running", "failed" and "idle" as in the state
- **AND** for every listed thread `needs_you` equals `threadIndicator(row) === "waiting"` for that thread's row, nested or not, in `buildThreadSidebarModel(state)`
- **AND** `needs_you` is true for the thread with the card, for the parent of the child with the card and for the workflow thread, and false for the Done thread and for the lead thread
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "the projection lists projects and threads with the mvp fields"`

## ADDED Requirements

### Requirement: The projection marks task members and lists a lead's pills

A task's workers and helpers SHALL carry `task_lead`. A task's lead SHALL carry `task_threads`. Both SHALL come from the shared task contract (`taskLeadOf` and `taskThreadsOf` in `apps/desktop/contracts/task-threads.ts`). Each pill's `status` and `needs_you` SHALL be its thread's own, without its children.

#### Scenario: Task members name their lead and the lead lists its pills

- **WHEN** the projection is built from a state with a worktree workspace W that uses OpenSpec, holding a lead thread L "Lead task" with child links to a designer D (role designer, with an open select card), an implementer I (role implementer, running), a reviewer R (role reviewer, archived) and a helper H1 "Check docs"; D has a child link to a helper H2 "Spike parser", created after H1; and a primary workspace without OpenSpec, holding a thread P with a child C (no role)
- **THEN** D, I, H1 and H2 have `task_lead` equal to L's id, and L, P and C have no `task_lead`
- **AND** L's `task_threads` ids and labels are, in order: L "Lead", D "Designer", I "Implementer", H1 "Check docs", H2 "Spike parser", and R has no pill
- **AND** the pill of D has `needs_you` true, the pill of I has status "running", and the pill of L has status "idle" and `needs_you` false
- **AND** L's own `needs_you` is true, from D's card
- **AND** D, I, H1, H2, P and C have no `task_threads`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "task members name their lead and the lead lists its pills"`
