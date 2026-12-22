## MODIFIED Requirements

### Requirement: The projection marks workflow subtask leads, lists a workflow's pills and flags rolled-up running

A thread SHALL carry `workflow_thread`, the workflow thread's key, exactly when `readOnlyEntryOf` returns kind "workflow" for it. A workflow thread SHALL carry `workflow_threads`: its own "Workflow" pill, then one pill per unarchived started subtask lead, pinned or not, in node order, labelled with the task id, with its row's marks. A summary SHALL carry `rolled_up_running` when its row's `runningSource` is "rolled-up".

#### Scenario: A workflow lists its subtask leads as pills and rows flag rolled-up running

- **WHEN** the projection is built from a state with a primary workspace holding a workflow thread F with a workflow record whose nodes are TASK-9.2 (ordinal 2, lead S2), TASK-9.1 (ordinal 1, lead S1), TASK-9.3 (no lead) and TASK-9.4 (lead S4, archived); a plain child thread C of F (no role); S1 and S2 in worktree workspaces that use OpenSpec; S1 idle with an implementer I1 (role implementer) that runs and a helper H1 (child link from S1, no role) that is idle; S2 idle with a designer D2 that has an open select card; and a thread R that runs itself
- **THEN** S1, S2, I1, D2 and H1 have `workflow_thread` equal to F's id, and F, C and R have none
- **AND** F's `workflow_threads` ids and labels are, in order: F "Workflow", S1 "TASK-9.1", S2 "TASK-9.2", and S4 has no pill
- **AND** the pill of S1 has status "idle" and `rolled_up_running` true, the pill of S2 has `needs_you` true, and the pill of F has `rolled_up_running` false and `needs_you` false
- **AND** `rolled_up_running` is true for S1, and false for R, I1, S2, D2 and C
- **AND** F has `needs_you` true and `rolled_up_running` false, because a waiting mark wins over a running one, as in the sidebar
- **AND** in the same state without D2's card, F has `needs_you` false and `rolled_up_running` true
- **AND** in the same state with S2 pinned, S2 still has `workflow_thread` F, and F's `workflow_threads` ids are still F, S1, S2, with S2's pill `needs_you` true
- **AND** S1 still has `task_threads` with I1, and I1 has `task_lead` S1
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "a workflow lists its subtask leads as pills and rows flag rolled-up running"`
