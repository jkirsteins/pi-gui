## ADDED Requirements

### Requirement: A thread summary says where its CI wait mark comes from

`projectThreads` SHALL set `ci_waiting` on a thread's `ThreadSummary` from `ciSource(entry)` of `apps/desktop/contracts/thread-groups.ts`: `own` when it returns "own", `rolled_up` when it returns "rolled-up". It SHALL leave the field out when `ciSource` returns nothing. So a summary has `ci_waiting` only when the desktop sidebar shows the CI mark for that row. Task pills (`task_threads`, `workflow_threads`) and thread-start rows SHALL not get the field.

#### Scenario: Only rows that show the CI mark carry ci_waiting

- **WHEN** the desktop state holds, in one project: a thread L titled "[CI] Add search"; a thread M titled "[Merge] Add tags"; a thread R titled "[CI] Add maps" that is running; a thread Q titled "[CI] Add charts" with an open ask-user question; and a workflow thread F titled "Run epic" whose workflow node TASK-9.1 has the lead S1 titled "[CI] Subtask one", in a worktree of that project
- **AND** `projectThreads` runs on that state
- **THEN** L and S1 have `ci_waiting` "own", F has `ci_waiting` "rolled_up", and M, R and Q have no `ci_waiting` key
- **AND** L, M, R, Q and S1 have the stage "merge"
- **AND** no pill in F's `workflow_threads` has a `ci_waiting` key
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "only rows that show the CI mark carry ci_waiting"`
