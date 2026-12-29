## ADDED Requirements

### Requirement: A task lead's row rolls up its hidden workers and helpers

A task's workers and helpers have no sidebar row, but the lead's row SHALL roll up their questions, runs and turn-gate waits as if they were nested under it, by the priority in "Status marks follow a fixed priority". A pinned worker or helper is still hidden and still rolls up into its lead. Archived workers and helpers SHALL NOT roll up.

#### Scenario: A task lead rolls up its hidden workers

- **WHEN** the sidebar model is built for an idle lead in a workspace with `kind: "worktree"` and `usesOpenSpec: true`, with two child links in the same workspace, an implementer (link `role: "implementer"`) and a helper (no `role`), in six cases: the implementer runs; the helper has an open question; the helper waits for a turn slot (`turnWait: "slot"`); the implementer runs and is archived; the implementer runs and is pinned; nothing runs, asks or waits
- **THEN** the lead's indicator is, in order: "running", "waiting", "slot", "none", "running", "none"
- **AND** in every case, `flattenThreadTrees` over the model's folder rows, with the lead's key in the expanded set, lists only the lead
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "a task lead rolls up its hidden workers"`

### Requirement: A rolled-up spinner is muted

When a row shows the running mark, `runningSource` in `apps/desktop/contracts/thread-groups.ts` SHALL say where it comes from: "own" when the row's thread runs, "rolled-up" when only threads under it run. The row SHALL carry that value in `data-running-source`. An "own" spinner SHALL use `--status-running`. A "rolled-up" spinner SHALL use the muted `--status-running-muted`, carry the class `session-row__status--rolled-up`, and stay legible in every theme.

#### Scenario: The running source is own or rolled up, in the status logic

- **WHEN** `runningSource` is given each of these rows: a running parent with a running child; an idle parent with a running child; an idle parent whose idle child has a running child, for the parent and for the middle child; a running thread with no children; an idle parent with a waiting child and a running child; an idle parent with no running thread under it
- **THEN** the results are, in order: "own", "rolled-up", "rolled-up", "rolled-up", "own", undefined, undefined
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "the running source is own or rolled up"`

#### Scenario: A rolled-up spinner is muted on the real sidebar

- **WHEN** the desktop app shows an expanded idle parent whose child is running, once for each theme preset in the Light and the Dark appearance
- **THEN** the parent row has `data-running-source="rolled-up"` and its `.session-row__status--running` element also has the class `session-row__status--rolled-up`
- **AND** the child row has `data-running-source="own"` and its `.session-row__status--running` element does not have that class
- **AND** the child spinner's computed `border-top-color` equals the computed value of `--status-running`, and the parent spinner's computed `border-top-color` equals the computed value of `--status-running-muted` and differs from the child's
- **AND** the parent spinner's `border-top-color` has a contrast of at least 3:1 against the opaque background behind it
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity --grep "a rolled-up spinner is muted"`

## MODIFIED Requirements

### Requirement: A row's running spinner rolls up from nested threads

When a thread or any thread nested under its row (any depth) runs and no higher-priority mark applies, the sidebar SHALL show the running spinner on that row (`data-sidebar-indicator="running"`), expanded or collapsed. Spinners SHALL have the same size and motion; colour follows "A rolled-up spinner is muted". Archived children SHALL NOT roll up. Pinned children with their own row SHALL NOT roll up; a pinned task member has none and rolls up.

#### Scenario: Idle parent with a running child, in the status logic

- **WHEN** the sidebar model holds an idle parent with one idle child and one running child
- **THEN** the parent's indicator is "running", the running child's indicator is "running", and the idle child's indicator is "none"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "idle parent shows running while a child runs"`

#### Scenario: A running grandchild rolls up to every ancestor

- **WHEN** the sidebar model holds an idle parent, its idle child, and that child's running child
- **THEN** both the parent and the middle child have the indicator "running"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "running grandchild rolls up to every ancestor"`

#### Scenario: Archived or pinned children do not roll up

- **WHEN** the sidebar model holds an idle parent linked to a running archived child and a running pinned child, and no other children
- **THEN** the parent's indicator is "none"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts --grep "archived or pinned children do not roll up"`

#### Scenario: The spinner appears, survives collapsing, and clears on the real sidebar

- **WHEN** the desktop app shows an idle parent thread with a nested child, the child starts a run, the parent's children are collapsed, and then the child's run completes
- **THEN** while the child runs the parent row has `data-sidebar-indicator="running"` and exactly one `.session-row__status--running` element, inside its `.session-row__leading` slot, both before and after collapsing
- **AND** once the child's run completes the parent row has `data-sidebar-indicator="none"` and no `.session-row__status--running` element
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity --grep "parent shows the running spinner while a child runs"`

#### Scenario: Lead and worker spinners look the same

- **WHEN** the desktop app shows an expanded idle parent whose child is running
- **THEN** the parent's and the child's `.session-row__status--running` elements have the same computed `width`, `height`, `border-top-width` and `animation-name`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-child-activity --grep "lead and worker spinners look the same"`

#### Scenario: No separate children-working mark remains

- **WHEN** the desktop source is searched for the old indicator value
- **THEN** the string `children-running` appears nowhere under `apps/desktop/src`
- **Verified by:** `sh -c '! grep -rn "children-running" apps/desktop/src'`
