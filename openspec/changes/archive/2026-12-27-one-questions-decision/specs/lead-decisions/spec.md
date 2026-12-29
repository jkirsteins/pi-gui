## MODIFIED Requirements

### Requirement: Each decision type has a project default and an optional thread pin

pi-gui SHALL know ten decision types, in this order: `question`, `backlog`, `understanding`, `design`, `amendment`, `worker_model`, `task_kind`, `waive_checks`, `merge` and `done`. Each SHALL have the value "ask" (Ask me) or "lead" (Lead decides). Every default SHALL be "ask". A saved value of a type that is not in the list SHALL be dropped when it is read. A project SHALL hold one default per type. A thread SHALL use its pin for a pinned type and its root project's default for every other type. A reset SHALL remove the pin. Defaults and pins SHALL be saved in ui-state and survive a restart.

#### Scenario: A thread follows the project default until the user pins a type

- **WHEN** the app store has a project P with a worktree W, a thread T in W and a thread U in P, the user sets P's default for `question` to "lead", pins `design` in T to "lead", then sets P's default for `design` to "ask" and for `done` to "lead", then resets `design` in T, and the ui-state is written and read back
- **THEN** after the first step, T and U both resolve `question` to "lead", and every other type to its default, with no type pinned
- **AND** after the pin, T resolves `design` to "lead" with `design` marked pinned, and U resolves `design` to "ask"
- **AND** after the two default changes, T still resolves `design` to "lead" and resolves `done` to "lead"
- **AND** after the reset, T resolves `design` to "ask" with no type pinned
- **AND** the ui-state read back gives the same resolution for T and U, and a thread in a project with no saved defaults resolves every type to its default
- **AND** the type list holds exactly the ten ids in order, every type's default is "ask", and reading the saved values `subtask_question` "lead" and `merge` "lead" gives only `merge` "lead"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lead-decision-settings.spec.ts -g "a thread follows the project default until the user pins a type"`
