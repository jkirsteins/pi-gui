## ADDED Requirements

### Requirement: A question a task lead asks in discuss follows Intent and scope

The type `understanding` SHALL have the label "Intent and scope". A question a task lead asks with `ask_user` in the discuss stage shapes the summary the user confirms, so it SHALL have the type `understanding`, not `question`. This SHALL hold for a subtask lead of an epic too: its card carries the type to the workflow thread, whose setting decides who answers. A finding outside the task SHALL keep the type `backlog`. A question in any later stage, and every question of a thread that runs a workflow, SHALL have the type `question`.

#### Scenario: A question in discuss follows Intent and scope and no other row

- **WHEN** a task lead with a host that answers every type as "ask" calls `ask_user` in the discuss stage, with no saved task state, as a subtask lead of an epic in the discuss stage, with the topic `out-of-scope` in the discuss stage, in each of the stages design, build, pr, review and monitor, in the discuss stage while the host says the thread runs a workflow, and as a workflow thread that is no lead
- **THEN** the cards carry the `decisionType` values `understanding`, `understanding`, `understanding`, `backlog`, five times `question`, `question` and `question`
- **AND** the label of `understanding` is "Intent and scope"
- **AND** with only `question` on "lead", a task lead's `ask_user` in the discuss stage with a `lead_decisions.question` entry shows the card to the user and posts no decision entry
- **AND** with only `understanding` on "lead", the same call with a `lead_decisions.understanding` entry shows no card, returns the lead's choice and posts one decision entry with the label "Intent and scope"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lead-decisions.test.ts "a question a task lead asks in discuss follows Intent and scope"`

## MODIFIED Requirements

### Requirement: Ask me keeps today's cards

On "ask" every lifecycle tool SHALL show the card it shows today and SHALL ignore `lead_decisions`. Every card of the lifecycle plugin that a decision type covers SHALL carry that type as `decisionType` in its dialog options: `ask_user` carries `backlog` when its `topic` is `out-of-scope`, else `understanding` when a task lead asks in the discuss stage, else `question`.

#### Scenario: On Ask me every card shows as before and carries its decision type

- **WHEN** a task lead with no host, and again with a host that answers every type as "ask", calls `ask_user` (topic `question`) in the design stage and in the discuss stage, `ask_user` (topic `out-of-scope`), `set_stage` from discuss to design in a project with a backlog, `set_stage` to build in a Spec task and in a Plan task, `amend_contract`, `switch_worker_model`, `switch_task_kind`, `waive_checks` and `set_stage` to done, each with a valid `lead_decisions` entry for its type, and the monitor settle runs for a ready pull request
- **THEN** each call shows the same card title and options as today, and each tool result is the one it returns today for the picked answer
- **AND** the cards carry the `decisionType` values `question`, `understanding`, `backlog`, `backlog` and `understanding`, `design`, `design`, `amendment`, `worker_model`, `task_kind`, `waive_checks`, `done`, and the merge card carries `merge`
- **AND** no decision entry is posted
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lead-decisions.test.ts "on Ask me every card shows as before and carries its decision type"`

### Requirement: On Lead decides the lead's tool call carries the decision

On "lead", a tool that would show a covered card SHALL take the lead's decision from `lead_decisions` (design.md decision 4), show no card, run every other step as today, apply it as the same answer on the card would, and post one decision entry. A missing, incomplete or invalid entry SHALL be refused before any gate, with nothing changed; with a user's merge approval saved, `set_stage` to done SHALL first run the read-only merged gate. The Task state SHALL name the types the lead decides.

#### Scenario: On Lead decides a tool takes the lead's decision, shows no card and posts a decision entry

- **WHEN** a task lead with a host that answers every type as "lead" calls, each with a valid `lead_decisions` entry, `ask_user` (topic `question`, choice "B") in the design stage, `ask_user` (topic `question`, choice "Raccoon") in the discuss stage, `ask_user` (topic `out-of-scope`, choice "File a backlog task"), `set_stage` from discuss to design (backlog choice "Continue without one", understanding), `set_stage` to build in a Spec task whose design check passes and in a Plan task, `amend_contract` with a changed scenario whose checks pass, `switch_worker_model`, `switch_task_kind`, `waive_checks` and `set_stage` to done after a merge (choice "Done, keep open")
- **THEN** no call shows a card, and each posts exactly one `pi-gui.decision` entry with its type, `decidedBy` "lead", the given why, cost and impact, and a what that names the card and the choice
- **AND** each call has the effect of the same answer on today's card: `ask_user` returns "B" and "Raccoon" in the lead's own name, the entry of the discuss question has the type `understanding`, the stage moves to design with the understanding saved, the approved spec copy and the approved plan copy are saved, the amendment is recorded, the pending model switch is written, the kind switches, the waiver is recorded with `by` "lead", and the stage moves to done
- **AND** the next Task state lists every type under "You decide"
- **AND** a call with no entry for its type, one with an empty `cost`, and an `ask_user` call whose choice is not an option each return a refusal that names `lead_decisions`, run no gate, show no card, post no entry and leave the task state unchanged
- **AND** with Done on "lead", a saved user merge approval for PR #21 and no `done` entry, `set_stage` to done is approved on the merge card when #21 merged, also when the app's pull request list names #20; when #22 merged, it makes exactly one `gh` call, then returns a refusal that names `lead_decisions.done`, shows no card and leaves the task state unchanged
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lead-decisions.test.ts "on Lead decides a tool takes the lead's decision, shows no card and posts a decision entry"`

### Requirement: A decision entry stands out in the desktop transcript

The desktop SHALL draw a `pi-gui.decision` entry as a decision entry, not as a plain custom message. It SHALL show who decided ("Decided by the lead" or "Decided by the workflow lead"), the type's label, the subtask when there is one, and the What, Why, Cost and Impact lines, with a background that differs from a plain custom message.

#### Scenario: A lead's own decision shows as a decision entry and no card

- **WHEN** in the desktop app the project's default for "Intent and scope" is "Lead decides", and the scripted model of a task lead in the discuss stage calls `ask_user` with the question "Which store?", the options "Disk" and "Memory" and `lead_decisions.understanding` with the choice "Disk", the why "The spec names disk.", the cost "None." and the impact "Data survives a restart.", and the thread also has a plain `lifecycle` custom message
- **THEN** the thread shows no `[data-question-card]` and no dialog, and the tool result the model gets names "Disk"
- **AND** the transcript has one `[data-testid="timeline-decision"]` element with `data-decided-by` "lead" that contains "Decided by the lead", "Intent and scope", "Which store?", "Disk", "The spec names disk.", "None." and "Data survives a restart."
- **AND** that element is not a `[data-testid="timeline-custom-message"]`, and its computed background color differs from that of the plain custom message
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lead-decisions.spec.ts -g "a lead's own decision shows as a decision entry and no card"`

### Requirement: Each decision type has a subtitle that says what it covers

The Lead decisions settings page and the thread's Decisions control SHALL show, under each type's label, the same one-sentence subtitle that says what the type covers. Both SHALL take it from one list.

#### Scenario: Each decision type shows the same subtitle in Settings and in the Decisions control

- **WHEN** in the desktop app a project has a task lead thread, and the user opens the Lead decisions settings page and then the thread's Decisions control
- **THEN** on both, each of the ten rows shows exactly this subtitle under its label:
  - `question`: "Every question that fits no other row here."
  - `backlog`: "Whether to file a backlog task, and what to do with findings outside the task."
  - `understanding`: "What you want: the lead's questions before a design, and whether its summary matches."
  - `design`: "Approving a design or a plan before the build, and changes to a running workflow's plan."
  - `amendment`: "Changes to an approved design or plan during review."
  - `worker_model`: "Moving a worker, such as the implementer or the reviewer, to another model."
  - `task_kind`: "Switching a task between a Spec and a Plan before the build."
  - `waive_checks`: "Running no more tests on this computer for a task. GitHub CI still runs them."
  - `merge`: "Approving a task's pull request for the merge queue."
  - `done`: "Marking a task done, or ending it without a merge."
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lead-decisions.spec.ts -g "each decision type shows the same subtitle in Settings and in the Decisions control"`
