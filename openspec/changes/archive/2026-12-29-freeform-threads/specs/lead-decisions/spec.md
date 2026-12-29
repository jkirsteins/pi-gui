## MODIFIED Requirements

### Requirement: Each decision type has a project default and an optional thread pin

pi-gui SHALL know nine decision types, in this order: `question` ("Other questions"), `backlog`, `understanding`, `design`, `amendment`, `worker_model`, `waive_checks`, `merge` and `done`. The type `question` SHALL cover every question that fits no other type. Each SHALL have the value "ask" (Ask me) or "lead" (Lead decides). Every default SHALL be "ask". A saved value of a type that is not in the list SHALL be dropped when it is read. A project SHALL hold one default per type. A thread SHALL use its pin for a pinned type and its root project's default for every other type. A reset SHALL remove the pin. Defaults and pins SHALL be saved in ui-state and survive a restart.

#### Scenario: A thread follows the project default until the user pins a type

- **WHEN** the app store has a project P with a worktree W, a thread T in W and a thread U in P, the user sets P's default for `question` to "lead", pins `design` in T to "lead", then sets P's default for `design` to "ask" and for `done` to "lead", then resets `design` in T, and the ui-state is written and read back
- **THEN** after the first step, T and U both resolve `question` to "lead", and every other type to its default, with no type pinned
- **AND** after the pin, T resolves `design` to "lead" with `design` marked pinned, and U resolves `design` to "ask"
- **AND** after the two default changes, T still resolves `design` to "lead" and resolves `done` to "lead"
- **AND** after the reset, T resolves `design` to "ask" with no type pinned
- **AND** the ui-state read back gives the same resolution for T and U, and a thread in a project with no saved defaults resolves every type to its default
- **AND** the type list holds exactly the nine ids in order, the label of `question` is "Other questions", every type's default is "ask", and reading the saved values `subtask_question` "lead", `subthread_card` "lead", `task_kind` "lead" and `merge` "lead" gives only `merge` "lead"
- **AND** a ui-state saved with P's defaults `subthread_card` "lead" and `done` "lead" and T's pin `subthread_card` "lead" reads back with P's default `done` "lead" only; T then resolves `done` to "lead" and every other type, `question` included, to "ask", with no type pinned
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lead-decision-settings.spec.ts -g "a thread follows the project default until the user pins a type"`

### Requirement: Settings and the thread's Decisions control set the defaults and the pins

Settings SHALL have a "Lead decisions" page for the selected project with one row per decision type, each with the choices "Ask me" and "Lead decides". A task lead thread and a workflow thread SHALL have a Decisions control in the thread header. It SHALL list every type with its value, mark each pinned type, let the user pin a type to "Ask me" or "Lead decides", and let the user reset a pinned type to the project default.

#### Scenario: Settings set the project defaults and a thread pins and resets a type

- **WHEN** in the desktop app a project has a task lead thread T, the user opens the Lead decisions settings page and sets "Other questions" to "Lead decides" there, opens T's Decisions control, pins "Done" to "Lead decides", sets "Done" to "Ask me" in Settings, restarts the app, and then resets "Done" in T's Decisions control
- **THEN** when the settings page opens it has exactly nine rows, the title of the row of `question` reads "Other questions", and it has no row for `subthread_card` or `task_kind`
- **AND** after the first step, T's Decisions control shows "Other questions" as "Lead decides" with no pinned mark
- **AND** after the pin and the Settings change, T's control shows "Done" as "Lead decides" with the pinned mark
- **AND** after the restart, the Settings page shows "Other questions" as "Lead decides" and "Done" as "Ask me", and T's control still shows "Done" pinned to "Lead decides"
- **AND** after the reset, T's control shows "Done" as "Ask me" with no pinned mark
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lead-decisions.spec.ts -g "settings set the project defaults and a thread pins and resets a type"`

### Requirement: Ask me keeps today's cards

On "ask" every lifecycle tool SHALL show the card it shows today and SHALL ignore `lead_decisions`. Every card of the lifecycle plugin that a decision type covers SHALL carry that type as `decisionType` in its dialog options: `ask_user` carries `backlog` when its `topic` is `out-of-scope`, else `understanding` when a task lead asks in the discuss stage, else `question`.

#### Scenario: On Ask me every card shows as before and carries its decision type

- **WHEN** a task lead with no host, and again with a host that answers every type as "ask", calls `ask_user` (topic `question`) in the design stage and in the discuss stage, `ask_user` (topic `out-of-scope`), `set_stage` from discuss to design in a project with a backlog, `set_stage` to build, `amend_contract`, `switch_worker_model`, `waive_checks` and `set_stage` to done, each with a valid `lead_decisions` entry for its type, and the monitor settle runs for a ready pull request
- **THEN** each call shows the same card title and options as today, and each tool result is the one it returns today for the picked answer
- **AND** the cards carry the `decisionType` values `question`, `understanding`, `backlog`, `backlog` and `understanding`, `design`, `amendment`, `worker_model`, `waive_checks`, `done`, and the merge card carries `merge`
- **AND** no decision entry is posted
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lead-decisions.test.ts "on Ask me every card shows as before and carries its decision type"`

### Requirement: On Lead decides the lead's tool call carries the decision

On "lead", a tool that would show a covered card SHALL take the lead's decision from `lead_decisions` (design.md decision 4), show no card, run every other step as today, apply it as the same answer on the card would, and post one decision entry. A missing, incomplete or invalid entry SHALL be refused before any gate, with nothing changed; with a user's merge approval saved, `set_stage` to done SHALL first run the read-only merged gate. The Task state SHALL name the types the lead decides.

#### Scenario: On Lead decides a tool takes the lead's decision, shows no card and posts a decision entry

- **WHEN** a task lead with a host that answers every type as "lead" calls, each with a valid `lead_decisions` entry, `ask_user` (topic `question`, choice "B") in the design stage, `ask_user` (topic `question`, choice "Raccoon") in the discuss stage, `ask_user` (topic `out-of-scope`, choice "File a backlog task"), `set_stage` from discuss to design (backlog choice "Continue without one", understanding), `set_stage` to build in a task whose design check passes, `amend_contract` with a changed scenario whose checks pass, `switch_worker_model`, `waive_checks` and `set_stage` to done after a merge (choice "Done, keep open")
- **THEN** no call shows a card, and each posts exactly one `pi-gui.decision` entry with its type, `decidedBy` "lead", the given why, cost and impact, and a what that names the card and the choice
- **AND** each call has the effect of the same answer on today's card: `ask_user` returns "B" and "Raccoon" in the lead's own name, the entry of the discuss question has the type `understanding`, the stage moves to design with the understanding saved, the approved spec copy is saved, the amendment is recorded, the pending model switch is written, the waiver is recorded with `by` "lead", and the stage moves to done
- **AND** the next Task state lists every type under "You decide"
- **AND** a call with no entry for its type, one with an empty `cost`, and an `ask_user` call whose choice is not an option each return a refusal that names `lead_decisions`, run no gate, show no card, post no entry and leave the task state unchanged
- **AND** with Done on "lead", a saved user merge approval for PR #21 and no `done` entry, `set_stage` to done is approved on the merge card when #21 merged, also when the app's pull request list names #20; when #22 merged, it makes exactly one `gh` call, then returns a refusal that names `lead_decisions.done`, shows no card and leaves the task state unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lead-decisions.test.ts "on Lead decides a tool takes the lead's decision, shows no card and posts a decision entry"`

### Requirement: Each decision type has a subtitle that says what it covers

The Lead decisions settings page and the thread's Decisions control SHALL show, under each type's label, the same one-sentence subtitle that says what the type covers. Both SHALL take it from one list.

#### Scenario: Each decision type shows the same subtitle in Settings and in the Decisions control

- **WHEN** in the desktop app a project has a task lead thread, and the user opens the Lead decisions settings page and then the thread's Decisions control
- **THEN** on both, each of the nine rows shows exactly this subtitle under its label:
  - `question`: "Every question that fits no other row here."
  - `backlog`: "Whether to file a backlog task, and what to do with findings outside the task."
  - `understanding`: "What you want: the lead's questions before a design, and whether its summary matches."
  - `design`: "Approving a design before the build, and changes to a running workflow's plan."
  - `amendment`: "Changes to an approved design during review."
  - `worker_model`: "Moving a worker, such as the implementer or the reviewer, to another model."
  - `waive_checks`: "Running no more tests on this computer for a task. GitHub CI still runs them."
  - `merge`: "Approving a task's pull request for the merge queue."
  - `done`: "Marking a task done, or ending it without a merge."
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lead-decisions.spec.ts -g "each decision type shows the same subtitle in Settings and in the Decisions control"`

