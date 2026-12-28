# lead-decisions Specification

## Purpose

TBD - created by archiving change lead-autonomous-decisions. Update Purpose after archive.

## Requirements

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

### Requirement: Only one lead decides

The lifecycle plugin SHALL ask pi-gui for the thread's settings with the bus event `pi-gui:decision-policy`. When no host answers, every type SHALL count as "ask". A thread SHALL decide by its settings only when it is not a workflow subtask lead, and it is a task lead or pi-gui says it runs a workflow. A workflow subtask lead SHALL never decide, also when it runs a workflow of its own. Every other thread SHALL show its cards as today, and workers and helpers SHALL keep their refusals.

#### Scenario: Only a task lead outside an epic or a workflow thread decides

- **WHEN** the plugin runs with a host that answers every type as "lead", and `ask_user` is called with a valid `lead_decisions.question` by a task lead, by a task lead whose workflow flag is set, by a task lead whose workflow flag is set and that the host also marks as a workflow thread, by a thread outside the lifecycle that the host marks as a workflow thread, by a thread outside the lifecycle that is not a workflow thread, by an implementer and by a helper
- **THEN** the task lead and the workflow thread show no card and each post one decision entry
- **AND** both leads with the workflow flag and the thread that is not a workflow thread each show the question card and post no decision entry
- **AND** the implementer and the helper each get the refusal they get today and show no card
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lead-decisions.test.ts "only a task lead outside an epic or a workflow thread decides"`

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

### Requirement: A lead's merge approval stands in the merge queue

A merge approval made by the lead SHALL stand while the task is in the merge queue. A later settle with the lead still deciding merges SHALL post no decision entry, send no message, emit no join and keep the approval, also while the pull request is not ready or a blocking finding is open.

#### Scenario: A lead's merge approval stands in the merge queue while the pull request is not ready

- **WHEN** a task lead in monitor with `merge` on "lead" settles while PR #21 is ready with no open blocking finding; then settles while a check of PR #21 is in progress; then the review log gets an open `- [ ] BLOCKING:` finding, PR #21 is ready again, and the lead settles
- **THEN** in all exactly one `merge-queued` message was sent, one `pi-gui.decision` entry was posted and `pi-gui:merge-queue-join` was emitted once
- **AND** after the last settle the task state still holds the merge approval `{ pr: 21, archive: false, by: "lead" }`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lead-decisions.test.ts "a lead's merge approval stands in the merge queue while the pull request is not ready"`

### Requirement: A user's merge card answer replaces a lead's merge approval

When a lead's merge approval is saved and the lead no longer decides merges, a ready settle SHALL offer the merge card. A Merge answer SHALL replace the lead's approval with the user's, emit the join again, which keeps the task's place in the queue, and send the card's `merge-queued` message. That approval SHALL approve Done like any merge card answer.

#### Scenario: A user's merge card answer replaces a saved lead approval

- **WHEN** a task lead in monitor with `merge` on "lead" settles while PR #21 is ready, so its approval is saved as made by the lead; then the lead's `merge` type changes to "ask", the lead settles again, and the merge card is answered "Merge, keep open"; then `gh` reports PR #21 merged and the lead calls `set_stage` to done
- **THEN** exactly one merge card "PR #21 is ready. Merge it?" was shown
- **AND** after the answer the task state holds the merge approval `{ pr: 21, archive: false }` with no `by`, two `merge-queued` messages were sent in all, the second containing "The user approved merging PR #21 from the merge card", and `pi-gui:merge-queue-join` was emitted twice with `pr` 21
- **AND** the `set_stage` reply contains "Done was approved on the merge card"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lead-decisions.test.ts "a user's merge card answer replaces a saved lead approval"`

### Requirement: On Lead decides for Merge an open pull request joins the merge queue without the merge card

When the task lead's `merge` type is "lead" and the monitor settle finds the pull request open and not a draft, with no open blocking finding, and the user has not removed it from the merge queue, the plugin SHALL show no merge card. It SHALL record the approval as made by the lead, post a decision entry, emit `pi-gui:merge-queue-join` and send one `merge-queued` message that starts no turn, without waiting for the checks or the branch. This approval SHALL NOT approve Done.

#### Scenario: On Lead decides for merge an open pull request joins the merge queue before its checks pass

- **WHEN** a task lead in monitor with `merge` on "lead" and `done` on "ask" settles while its pull request #21 is open, not a draft, has one check in progress and conflicts with its base, and the review log has no open blocking finding, then settles again, and later calls `set_stage` to done after the merge
- **THEN** no merge card is shown, the task state holds the merge approval `{ pr: 21, archive: false, by: "lead" }`, one `pi-gui.decision` entry for `merge` is decided by the lead, says "Approved PR #21 for merge by the lead's decision" and gives as its reason "PR #21 is open, not a draft and has no open blocking finding. The merge queue merges it only when every required check passed on a commit that holds the latest base.", `pi-gui:merge-queue-join` was emitted once with `pr` 21, and exactly one `merge-queued` message was sent, not set to start a turn, also after the second settle; no `merge-approved` message was sent
- **AND** the `set_stage` call to done shows the Done card, whose title starts with "PR #21 merged into main by the lead's decision."
- **AND** with an open blocking finding in the review log, the settle shows no merge card, posts no entry, emits no join and sends no message
- **AND** with the pull request a draft, the settle shows no merge card, posts no entry, emits no join and records no merge approval
- **AND** with every type on "ask" and the same pull request, the settle shows no merge card and emits no join
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lead-decisions.test.ts "on Lead decides for merge an open pull request joins the merge queue before its checks pass"`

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

### Requirement: A question a task lead asks in discuss follows Intent and scope

The type `understanding` SHALL have the label "Intent and scope". A question a task lead asks with `ask_user` in the discuss stage shapes the summary the user confirms, so it SHALL have the type `understanding`, not `question`. This SHALL hold for a subtask lead of an epic too: its card carries the type to the workflow thread, whose setting decides who answers. A finding outside the task SHALL keep the type `backlog`. A question in any later stage, and every question of a thread that runs a workflow, SHALL have the type `question`.

#### Scenario: A question in discuss follows Intent and scope and no other row

- **WHEN** a task lead with a host that answers every type as "ask" calls `ask_user` in the discuss stage, with no saved task state, as a subtask lead of an epic in the discuss stage, with the topic `out-of-scope` in the discuss stage, in each of the stages design, build, pr, review and monitor, in the discuss stage while the host says the thread runs a workflow, and as a workflow thread that is no lead
- **THEN** the cards carry the `decisionType` values `understanding`, `understanding`, `understanding`, `backlog`, five times `question`, `question` and `question`
- **AND** the label of `understanding` is "Intent and scope"
- **AND** with only `question` on "lead", a task lead's `ask_user` in the discuss stage with a `lead_decisions.question` entry shows the card to the user and posts no decision entry
- **AND** with only `understanding` on "lead", the same call with a `lead_decisions.understanding` entry shows no card, returns the lead's choice and posts one decision entry with the label "Intent and scope"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lead-decisions.test.ts "a question a task lead asks in discuss follows Intent and scope"`

### Requirement: A lead asks the user against Lead decides only with a reason

`ask_user` SHALL take an optional `ask_reason`. When the caller decides by its settings, the question's type is "lead" there and `ask_reason` is a text that is not empty, the tool SHALL show the card to the user as on "ask" and SHALL post no decision entry, whatever `lead_decisions` holds. The card's context SHALL then start with the line "**Why you are asked:** <reason> (<label of the type> is set to Lead decides.)", after the answer to the user's reply when the card has one. In every other case `ask_reason` SHALL change nothing: on "ask", for a subtask lead of an epic, and when it is empty. When `ask_user` refuses a call because the caller decides and its `lead_decisions` entry is missing or wrong, the refusal SHALL end with "Only when the answer is the user's own to give, call ask_user again with ask_reason."

#### Scenario: The card shows with the reason, and only against the setting

- **WHEN** a task lead in the design stage, and a thread that runs a workflow, each with a host that answers every type as "lead", call `ask_user` with the question "Which art style?", the context "Four samples.", an `ask_reason` of "The look is the user's taste." with blanks around it, and a `lead_decisions.question` entry, and the user picks an option
- **THEN** each call shows one card with the `decisionType` `question` and the title "Which art style?", a blank line, "**Why you are asked:** The look is the user's taste. (Other questions is set to Lead decides.)", a blank line and "Four samples."; returns the user's answer; and posts no decision entry
- **AND** the same call with no `ask_reason` and no `lead_decisions` shows no card, and its reply starts with "Other questions is set to Lead decides, so you decide it" and ends with "Nothing changed. Only when the answer is the user's own to give, call ask_user again with ask_reason."; and a call whose `ask_reason` is only blanks shows no card
- **AND** with every type on "ask", and for a subtask lead of an epic whose host answers "lead", the call with the `ask_reason` shows the card with the title "Which art style?", a blank line and "Four samples."
- **AND** a second call that also gives `answer_to_reply` "Noted." shows the answer block first, then the "Why you are asked" line, then the context
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lead-decisions.test.ts "ask_user with ask_reason shows the card on Lead decides, with the reason on it"`

#### Scenario: The desktop shows the card, its reason and the question mark

- **WHEN** in the desktop app a lead thread in the discuss stage, in a project whose "Intent and scope" default is "Lead decides", calls `ask_user` with the question "Which art style?", the options "Line art" and "Cartoon" and the `ask_reason` "The look is the user's taste."
- **THEN** one question card shows with "Which art style?"; the open question in the transcript shows "Why you are asked: The look is the user's taste. (Intent and scope is set to Lead decides.)" and the context; no decision entry shows; and the thread's sidebar row has the indicator "waiting"
- **AND** after the user ticks "Cartoon" and sends, the card closes, the model gets 'The user answered "Which art style?" with: Cartoon.' and no decision entry shows
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lead-decisions.spec.ts -g "a lead asks the user against Lead decides, and the card shows its reason"`
