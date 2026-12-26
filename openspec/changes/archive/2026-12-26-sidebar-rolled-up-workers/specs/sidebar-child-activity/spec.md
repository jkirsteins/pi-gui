## ADDED Requirements

### Requirement: The rolled-up workers text names who is working

For a row with a rolled-up running mark, `rolledUpWorkers` SHALL name the running threads at any depth under it, joined by `, `: on a workflow row the backlog IDs of running subtasks in numeric-aware order, then each running worker role once in `WORKER_ROLES` order, then the other running threads as `1 helper` or `<n> helpers`.

#### Scenario: Roles in fixed order, then a helper count, from any depth

- **WHEN** the sidebar model is built for an idle lead in a workspace with `kind: "worktree"` and `usesOpenSpec: true`, whose child links in the same workspace are: two implementers (`role: "implementer"`), a reviewer, a designer, a babysitter, a helper H1 (no `role`), a helper H2 under H1, and a helper H3, in four cases: (a) both implementers, the reviewer, H2 and H3 run, and H1 and the designer are idle; (b) only H2 runs; (c) only the babysitter and the designer run; (d) the babysitter, the reviewer, one implementer and the designer run, and no helper runs
- **THEN** `rolledUpWorkers` of the lead's entry is, in order: "Implementer, Reviewer, 2 helpers", "1 helper", "Designer, PR Babysitter", "Designer, Implementer, Reviewer, PR Babysitter"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "rolled-up workers name roles in order, then count helpers"`

#### Scenario: A workflow row names its running subtasks by backlog ID

- **WHEN** the sidebar model is built for an idle workflow thread with four subtask leads, in node order: TASK-14 (the lead runs), TASK-12 (the lead is idle and its implementer runs), TASK-13 (nothing runs), TASK-9 (the lead runs)
- **THEN** `rolledUpWorkers` of the workflow row's entry is "TASK-9, TASK-12, TASK-14"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "a workflow row names its running subtasks by backlog id"`

### Requirement: The rolled-up workers text sits on the subtitle line

The row SHALL show the text in a `.session-row__running-workers` element on its first subtitle line (workflow progress, else backlog task ID, else project label), after ` - `. A row with none of these lines SHALL show the text as its own subtitle line. The row SHALL show no text when its own thread runs or when no thread under it runs.

#### Scenario: A parent names its running workers on its backlog line, on the real sidebar

- **WHEN** the desktop app shows a collapsed idle parent titled "[Build] TASK-77: Lead task" in a project with a backlog, so its ID is the "Open TASK-77 in Backlog" button, with an implementer child (brief `Role: implementer | Effort: medium | Task: Lead task`), a helper child, and a helper grandchild under that helper, and the implementer, the helper and the grandchild start runs
- **THEN** the parent row's `.session-row__running-workers` element has the text "Implementer, 2 helpers", and the parent row's `.session-row__subtitle` element has the text "TASK-77 - Implementer, 2 helpers"
- **AND** the top of `.session-row__running-workers` is within 1px of the top of the "Open TASK-77 in Backlog" button, its left edge is at or right of the button's right edge, its right edge is at or left of the right edge of `.session-row__select`, and the parent row's height is within 0.5px of its height before the runs started
- **AND** when the parent itself then starts a run, the parent row has `data-running-source="own"` and no `.session-row__running-workers` element
- **AND** when the parent's run and the three child runs complete, the parent row has `data-sidebar-indicator="none"` and no `.session-row__running-workers` element
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity --grep "a parent names its running workers on its backlog line"`

#### Scenario: A row with no subtitle line gets the text as its own line, on the real sidebar

- **WHEN** the user picks Customize Sidebar > Grouping > Workspace, and the desktop app shows, in its project folder list, a collapsed idle parent titled "Lead task" (no backlog task ID, no workflow) with one plain child (no role), and the child starts a run
- **THEN** the parent row has exactly one `.session-row__subtitle` element, with the text "1 helper" and no " - ", and its `.session-row__running-workers` element has the text "1 helper"
- **AND** the top of `.session-row__subtitle` is at or below the bottom of `.session-row__title`, and the parent row is taller than before the run started
- **AND** when the child's run completes, the parent row has no `.session-row__subtitle` and no `.session-row__running-workers` element, and its height is within 0.5px of its height before the run started
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity --grep "a row with no subtitle line gets the text as its own line"`

#### Scenario: A pinned parent names its running workers on its project label line, on the real sidebar

- **WHEN** the desktop app shows the same parent and plain child, the user pins the parent with the Pin button on its sidebar row, so it shows in the Pinned list with its project label, and the child starts a run
- **THEN** the pinned parent row's `.session-row__running-workers` element has the text "1 helper", and its `.session-row__subtitle` element has the text `<label> - 1 helper`, where `<label>` is the text of its `.session-row__context` element
- **AND** the top of `.session-row__running-workers` is within 1px of the top of `.session-row__context`, and the pinned row's height is within 0.5px of its height before the run started
- **AND** when the child's run completes, the pinned row has no `.session-row__running-workers` element and its `.session-row__subtitle` text equals its `.session-row__context` text
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity --grep "a pinned parent names its running workers on its project label line"`

#### Scenario: A workflow row names its running subtasks on its progress line, on the real sidebar

- **WHEN** the desktop app shows an idle workflow thread with two running subtasks, TASK-12 and TASK-14, whose leads start runs
- **THEN** the workflow row's `.session-row__running-workers` element has the text "TASK-12, TASK-14", its `workflow-progress` element keeps the text "0 of 2 merged - 2 running", and the top of `.session-row__running-workers` is within 1px of the top of the `workflow-progress` element
- **AND** when the TASK-12 lead's run completes, the text is "TASK-14"
- **AND** when the TASK-14 lead's run completes, the workflow row has no `.session-row__running-workers` element
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity --grep "a workflow row names its running subtasks on its progress line"`
