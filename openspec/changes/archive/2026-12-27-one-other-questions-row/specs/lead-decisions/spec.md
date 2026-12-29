## MODIFIED Requirements

### Requirement: Each decision type has a project default and an optional thread pin

pi-gui SHALL know ten decision types, in this order: `question` ("Other questions"), `backlog`, `understanding`, `design`, `amendment`, `worker_model`, `task_kind`, `waive_checks`, `merge` and `done`. The type `question` SHALL cover every question that fits no other type. Each SHALL have the value "ask" (Ask me) or "lead" (Lead decides). Every default SHALL be "ask". A saved value of a type that is not in the list SHALL be dropped when it is read. A project SHALL hold one default per type. A thread SHALL use its pin for a pinned type and its root project's default for every other type. A reset SHALL remove the pin. Defaults and pins SHALL be saved in ui-state and survive a restart.

#### Scenario: A thread follows the project default until the user pins a type

- **WHEN** the app store has a project P with a worktree W, a thread T in W and a thread U in P, the user sets P's default for `question` to "lead", pins `design` in T to "lead", then sets P's default for `design` to "ask" and for `done` to "lead", then resets `design` in T, and the ui-state is written and read back
- **THEN** after the first step, T and U both resolve `question` to "lead", and every other type to its default, with no type pinned
- **AND** after the pin, T resolves `design` to "lead" with `design` marked pinned, and U resolves `design` to "ask"
- **AND** after the two default changes, T still resolves `design` to "lead" and resolves `done` to "lead"
- **AND** after the reset, T resolves `design` to "ask" with no type pinned
- **AND** the ui-state read back gives the same resolution for T and U, and a thread in a project with no saved defaults resolves every type to its default
- **AND** the type list holds exactly the ten ids in order, the label of `question` is "Other questions", every type's default is "ask", and reading the saved values `subtask_question` "lead", `subthread_card` "lead" and `merge` "lead" gives only `merge` "lead"
- **AND** a ui-state saved with P's defaults `subthread_card` "lead" and `done` "lead" and T's pin `subthread_card` "lead" reads back with P's default `done` "lead" only; T then resolves `done` to "lead" and every other type, `question` included, to "ask", with no type pinned
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lead-decision-settings.spec.ts -g "a thread follows the project default until the user pins a type"`

### Requirement: Settings and the thread's Decisions control set the defaults and the pins

Settings SHALL have a "Lead decisions" page for the selected project with one row per decision type, each with the choices "Ask me" and "Lead decides". A task lead thread and a workflow thread SHALL have a Decisions control in the thread header. It SHALL list every type with its value, mark each pinned type, let the user pin a type to "Ask me" or "Lead decides", and let the user reset a pinned type to the project default.

#### Scenario: Settings set the project defaults and a thread pins and resets a type

- **WHEN** in the desktop app a project has a task lead thread T, the user opens the Lead decisions settings page and sets "Other questions" to "Lead decides" there, opens T's Decisions control, pins "Done" to "Lead decides", sets "Done" to "Ask me" in Settings, restarts the app, and then resets "Done" in T's Decisions control
- **THEN** when the settings page opens it has exactly ten rows, the title of the row of `question` reads "Other questions", and it has no row for `subthread_card`
- **AND** after the first step, T's Decisions control shows "Other questions" as "Lead decides" with no pinned mark
- **AND** after the pin and the Settings change, T's control shows "Done" as "Lead decides" with the pinned mark
- **AND** after the restart, the Settings page shows "Other questions" as "Lead decides" and "Done" as "Ask me", and T's control still shows "Done" pinned to "Lead decides"
- **AND** after the reset, T's control shows "Done" as "Ask me" with no pinned mark
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lead-decisions.spec.ts -g "settings set the project defaults and a thread pins and resets a type"`

### Requirement: A decision entry stands out in the desktop transcript

The desktop SHALL draw a `pi-gui.decision` entry as a decision entry, not as a plain custom message. It SHALL show who decided ("Decided by the lead" or "Decided by the workflow lead"), the type's label, the subtask when there is one, and the What, Why, Cost and Impact lines, with a background that differs from a plain custom message.

#### Scenario: A lead's own decision shows as a decision entry and no card

- **WHEN** in the desktop app the project's default for "Other questions" is "Lead decides", and the scripted model of a task lead calls `ask_user` with the question "Which store?", the options "Disk" and "Memory" and `lead_decisions.question` with the choice "Disk", the why "The spec names disk.", the cost "None." and the impact "Data survives a restart.", and the thread also has a plain `lifecycle` custom message
- **THEN** the thread shows no `[data-question-card]` and no dialog, and the tool result the model gets names "Disk"
- **AND** the transcript has one `[data-testid="timeline-decision"]` element with `data-decided-by` "lead" that contains "Decided by the lead", "Other questions", "Which store?", "Disk", "The spec names disk.", "None." and "Data survives a restart."
- **AND** that element is not a `[data-testid="timeline-custom-message"]`, and its computed background color differs from that of the plain custom message
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lead-decisions.spec.ts -g "a lead's own decision shows as a decision entry and no card"`

## ADDED Requirements

### Requirement: One rule gives the decision type of every card

A card SHALL have one decision type, whatever thread raised it: a task lead, a subtask lead, a worker or a helper. The type SHALL be the card's own `decisionType` when it names a known type, else `question`. One shared function SHALL give this type to the routing of cards, the drawn cards, the notifications and the decision entries. For a card of a thread under an entry point, the entry point's setting for that type SHALL decide who answers a choice or a confirmation: the user on "ask", the entry point's agent on "lead". The settings of the thread that raised the card SHALL NOT count. A text prompt SHALL always wait for the user. A thread's own card in its own thread SHALL always wait for the user.

#### Scenario: Every card follows the row of its own type, whatever thread raised it

- **WHEN** the shared function is asked for the type of a `select` card with `decisionType` `merge`, a confirm card with `decisionType` `design`, a `select` card with no `decisionType`, a `select` card marked `askUser` with no `decisionType`, a confirm card with no `decisionType`, a text prompt, and a `select` card with the unknown `decisionType` `subthread_card`
- **THEN** the types are `merge`, `design`, `question`, `question`, `question`, `question` and `question`
- **WHEN** an app state has a task lead T in a task worktree with an open `select` card tg with no `decisionType`; T's reviewer R with an open `select` card rm with `decisionType` `merge`, an open `select` card rg and an open confirm card rc with no `decisionType`, and an open text prompt ri; and a workflow thread W whose lead L of TASK-1.2 has the open cards lm, lg, lc and li of the same four kinds, and L's implementer I has an open `select` card im with `decisionType` `merge` and an open `select` card ig with no `decisionType`
- **THEN** with every type at its default, the cards shown in T are tg, rm, rg, rc and ri, and the cards shown in W are lm, lg, lc, li, im and ig
- **AND** after T pins `merge` to "lead", the cards shown in T are tg, rg, rc and ri; after T pins only `question` to "lead", they are tg, rm and ri; after R pins `question` to "lead" and T pins nothing, they are again all five
- **AND** after W pins `merge` to "lead", the cards shown in W are lg, lc, li and ig; after W pins only `question` to "lead", they are lm, li and im; after L pins `question` and `merge` to "lead" and W pins nothing, they are again all six
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/sub-thread-cards.spec.ts -g "every card follows the row of its own type, whatever thread raised it"`
