## ADDED Requirements

### Requirement: A phone from version 15 gets the Sub-thread cards type and the raising thread's label

For a phone whose session version is 15 or more, the desktop SHALL send the `subthread_card` row in `thread_decisions` and `project_decisions`, SHALL take `set_decision` and `set_decision_default` for it, and SHALL send its `pi-gui.decision` entries. For an older phone it SHALL leave that row and those entries out and send every other row and entry as before. Every phone SHALL get the raising thread's label as `from` on a sub-thread card and on its question record.

#### Scenario: A phone from version 15 gets the Sub-thread cards type, and an older phone does not

- **WHEN** a phone view host has a project P and a task lead thread T in a worktree of P, with every type at its default; T's reviewer R (link role `reviewer`) has an open `select` card r1 "Allow a forced git command?"; T's transcript holds a `pi-gui.decision` entry for `subtask_question`, one for `subthread_card` decided by the lead, and a question record of r1 with the label "Reviewer"; and a phone at version 15 asks for T's decisions and P's decisions, sends `set_decision` for T with `subthread_card` "lead", and opens T
- **THEN** T's answer and P's answer each have twelve rows, with the row `subthread_card` "Sub-thread cards" "ask" after `subtask_question`
- **AND** the command calls the store's thread decision function once with (T, `subthread_card`, "lead") and answers `command_result` ok
- **AND** T's transcript for the phone has two entries of kind `decision`, with the types `subtask_question` and `subthread_card`, and a question entry for r1 whose `from` is "Reviewer"; and T's cards are one card r1 whose `thread` is R and whose `from` is "Reviewer"
- **WHEN** the same is done for a phone at version 14
- **THEN** each answer has eleven rows and no row `subthread_card`; T's transcript for the phone has exactly one entry of kind `decision`, of type `subtask_question`, and every other entry the same as at version 15; and the card r1 and its question entry still carry `from` "Reviewer"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-decisions.spec.ts -g "a phone from version 15 gets the sub-thread cards type, and an older phone does not"`

## MODIFIED Requirements

### Requirement: The phone gets decision entries from version 13

The desktop SHALL send every `pi-gui.decision` entry of an opened thread to a phone whose session version is 13 or more as a transcript entry of kind `decision`, with the type, the type's label, who decided, the subtask when there is one, and the what, why, cost and impact texts. An entry of type `subthread_card` SHALL need version 15. For a phone at an older version it SHALL leave those entries out and send every other entry as before.

#### Scenario: Decision entries go to a phone from version 13 and are left out for older phones

- **WHEN** a transcript holds a user message, a `pi-gui.decision` entry decided by the lead for `question`, a `pi-gui.decision` entry decided by the workflow lead for `design` with the subtask "TASK-1.2 Second", and an assistant reply, and it is projected once for a phone at version 13 and once for a phone at version 12
- **THEN** at version 13 the entries are, in order, user, decision, decision and assistant; the first decision entry has the label "Questions", `decided_by` `lead` and the four texts; the second has the label "Design and plan approval", `decided_by` `workflow_lead`, the subtask "TASK-1.2 Second" and the four texts
- **AND** at version 12 the entries are user and assistant, with the same index order and texts as before this change
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-decisions.spec.ts -g "decision entries go to a phone from version 13 and are left out for older phones"`

### Requirement: The phone reads and sets decision settings through the desktop's paths

The desktop SHALL answer `thread_decisions_request` for a thread with a Decisions control, and `project_decisions_request`, with one row per type in the order of the type list, the row `subthread_card` only from version 15: label, value and, for a thread, whether it is pinned. `set_decision` and `set_decision_default` SHALL call the store functions of the Decisions control and the Settings page. A command with a bad type, value, thread or project SHALL be refused.

#### Scenario: The phone reads and sets decision settings through the desktop's paths

- **WHEN** a phone view host has a project P with defaults `question` "lead" and a task lead thread T with `done` pinned to "lead", and the phone asks for T's decisions and P's decisions, sends `set_decision` for T with `design` "lead" and then with `done` `default`, sends `set_decision_default` for P with `merge` "lead", and sends `set_decision` with the type "wizard", `set_decision_default` with the value `default`, and `set_decision` for a worker thread
- **THEN** T's answer has the eleven rows in order, with `question` "lead" not pinned, `done` "lead" pinned and `subtask_question` "lead" not pinned; P's answer has `question` "lead" and every other row at its default, none pinned
- **AND** the first two commands each call the store's thread decision function once, with (T, `design`, "lead") and (T, `done`, `default`), and the third calls the store's default function once with (P, `merge`, "lead"); each answers `command_result` ok
- **AND** the last three each answer `command_result` not ok with an error and call no store function
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-decisions.spec.ts -g "the phone reads and sets decision settings through the desktop's paths"`
