## RENAMED Requirements

- FROM: `### Requirement: The archive tool archives a workflow child with its whole tree`
- TO: `### Requirement: The archive tool archives a thread with everything under it`

## REMOVED Requirements

### Requirement: The archive tool skips children that are not idle

**Reason**: It refused a child with its own unarchived children and any thread that is not a direct child. The tool now reaches the caller's whole tree and archives a thread with everything under it.

**Migration**: Replaced by "The archive tool skips targets that are not idle or not under the caller", which keeps the four idle scenarios unchanged. The scenario "Child with its own unarchived children" becomes "A child is archived with its own unarchived children" under "The archive tool archives a thread with everything under it".

## MODIFIED Requirements

### Requirement: The archive tool archives a thread with everything under it

`archive_child_threads` SHALL accept any thread under the caller: its children, the subtask leads of the workflow it runs, and the threads under those. It SHALL archive every unarchived thread under the target, each after the threads under it, then the target. If one of them is busy, it SHALL archive none and skip the target with the reason `Thread "<title>" under it is running or has queued messages; nothing was archived.`

#### Scenario: An idle workflow child is archived with its leads and their workers

- **WHEN** a parent calls `archive_child_threads` for its idle direct child F, and F runs a workflow with an idle lead L1 that has an idle designer D1, an idle lead L2 with no workers, and an already archived lead L3
- **THEN** the result lists F as archived, the idle archive writes go to D1, L1, L2 and F in that order, L3 gets no write, the owned worktrees of D1, L1, L2 and F are retired, and the scheduled tasks of D1, L1, L2 and F are deleted
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts -g "an idle workflow child is archived with its leads and their workers"`

#### Scenario: A workflow child with a busy thread in its tree is skipped whole

- **WHEN** a parent calls `archive_child_threads` for its idle direct child F, and F runs a workflow with an idle lead L1 whose designer "Designer: Add a page" is running
- **THEN** F is skipped with the reason `Thread "Designer: Add a page" under it is running or has queued messages; nothing was archived.`, and no archive is written for F, L1 or the designer
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts -g "a workflow child with a busy thread in its tree is skipped whole"`

#### Scenario: A child is archived with its own unarchived children

- **WHEN** a parent calls `archive_child_threads` for its idle direct child, and the user restores that child's archived child while the tool opens it
- **THEN** the result lists the child as archived, and the idle archive writes go to the restored grandchild and then the child
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts -g "a grandchild restored while the child opens is archived with the child"`

#### Scenario: A workflow thread archives a subtask lead and nothing outside its tree

- **WHEN** a workflow thread W runs a workflow with an idle lead L1 that has an idle implementer I1 with an idle helper H1, an idle lead L2 with an idle reviewer R2, and a running lead L3; and W calls `archive_child_threads` with L1's session id, R2's `workspaceId:sessionId` key, L3's session id, and the session id of a child of another thread
- **THEN** the result lists L1 and R2 as archived; the idle archive writes go to H1, I1, L1 and R2 in that order; L2 gets no write
- **AND** L3 is skipped with the reason "Child thread is running or has queued messages; it was not archived.", and the other thread's child is skipped with the reason "Only threads under this thread can be archived."
- **AND** the tool's description contains "with every thread under them", and one guideline still says to archive only after the user explicitly asks
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts -g "a workflow thread archives a subtask lead and nothing outside its tree"`

## ADDED Requirements

### Requirement: The archive tool skips targets that are not idle or not under the caller

The tool SHALL skip, with a reason and without archiving, a target that is running, has queued messages, has not started its work, or is already archived. It SHALL skip a thread that is not under the caller, and the caller itself, with the reason "Only threads under this thread can be archived."

#### Scenario: Running child

- **WHEN** a parent calls `archive_child_threads` for its direct child that is running
- **THEN** the child is skipped with the reason "Child thread is running or has queued messages; it was not archived." and no archive is written
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts -g "a running child is refused"`

#### Scenario: Child with queued messages

- **WHEN** a parent calls `archive_child_threads` for its direct child that is not running but has a queued message
- **THEN** the child is skipped with the reason "Child thread is running or has queued messages; it was not archived." and no archive is written
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts -g "a child with queued messages is refused"`

#### Scenario: Child that has not started

- **WHEN** a parent calls `archive_child_threads` for its direct child that is idle but has no worker response yet
- **THEN** the child is skipped with the reason "Child thread has not started its work; it was not archived." and no archive is written
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts -g "a child that has not started is refused"`

#### Scenario: Already archived child

- **WHEN** a parent calls `archive_child_threads` for its direct child and the user archives that child while the tool opens it
- **THEN** the child is skipped with the reason "Child thread is already archived." and no second archive is written
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/archive-child-threads.spec.ts -g "a child the user archived while it opened is not archived again"`

### Requirement: A helper is archived once its report reaches its parent

A helper is a child whose `create_child_thread` prompt has no `Role:` header. In every thread, when a run-ended thread message from a helper is appended to its parent's transcript, or the parent stops it with `stop_child_thread`, the app SHALL archive the helper with every thread under it, as `archive_child_threads` does. It SHALL do so only while that tree is idle and the helper owes its parent no newer notice. A child whose prompt names a role SHALL NOT be archived by this rule.

#### Scenario: A helper is archived once its report reaches its parent

- **WHEN** a parent P has an idle helper H with an idle child G, an idle helper H2, a running helper H3, an idle designer D (prompt "Role: designer | Effort: medium | Task: X") and an idle helper H4 that owes P a newer notice; then P's transcript gets a run-ended thread message, one at a time, from H with status completed, from H2 with status failed, from H3, from D and from H4; and P calls `stop_child_thread` for an idle helper H5
- **THEN** before any message is appended, nothing is archived
- **AND** after the messages, the idle archive writes are G, H and H2 in that order, and H3, D and H4 get no write
- **AND** H5 gets an archive write after its stop note, and the stop result text contains "It was archived."
- **AND** a `create_child_thread` guideline contains "A child whose prompt has no Role: header is archived once its report reaches you. For more work, start a new child thread."
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/helper-auto-archive.spec.ts -g "a helper is archived once its report reaches its parent"`
