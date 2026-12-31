## REMOVED Requirements

### Requirement: A phone from version 15 gets the Sub-thread cards type and the raising thread's label

**Reason**: The decision type `subthread_card` is removed, so no phone gets its row. The new requirement "No phone gets a Sub-thread cards row, and every phone gets the raising thread's label" replaces this one. It keeps the rule for the raising thread's label and for decision entries saved under the removed type.
**Migration**: None. A phone shows the rows the desktop sends. A user who had "Sub-thread cards" on "Lead decides" sets "Other questions" to "Lead decides" to get the same result for cards with no type of their own.

## MODIFIED Requirements

### Requirement: The phone gets decision entries from version 13

The desktop SHALL send every `pi-gui.decision` entry of an opened thread to a phone whose session version is 13 or more as a transcript entry of kind `decision`, with the type and the label saved in the entry, who decided, the subtask when there is one, and the what, why, cost and impact texts. An entry saved under the removed type `subthread_card` SHALL need version 15. For a phone at an older version it SHALL leave those entries out and send every other entry as before.

#### Scenario: Decision entries go to a phone from version 13 and are left out for older phones

- **WHEN** a transcript holds a user message, a `pi-gui.decision` entry decided by the lead for `question`, a `pi-gui.decision` entry decided by the workflow lead for `design` with the subtask "TASK-1.2 Second", and an assistant reply, and it is projected once for a phone at version 13 and once for a phone at version 12
- **THEN** at version 13 the entries are, in order, user, decision, decision and assistant; the first decision entry has the label "Other questions", `decided_by` `lead` and the four texts; the second has the label "Design and plan approval", `decided_by` `workflow_lead`, the subtask "TASK-1.2 Second" and the four texts
- **AND** at version 12 the entries are user and assistant, with the same index order and texts as before this change
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-decisions.spec.ts -g "decision entries go to a phone from version 13 and are left out for older phones"`

### Requirement: The phone reads and sets decision settings through the desktop's paths

The desktop SHALL answer `thread_decisions_request` for a thread with a Decisions control, and `project_decisions_request`, with one row per decision type, in the order of the `lead-decisions` capability, the same rows for every phone version: label, value and, for a thread, whether it is pinned. `set_decision` and `set_decision_default` SHALL call the store functions of the Decisions control and the Settings page. A command with a bad type, value, thread or project SHALL be refused.

#### Scenario: The phone reads and sets decision settings through the desktop's paths

- **WHEN** a phone view host has a project P with defaults `question` "lead" and a task lead thread T with `done` pinned to "lead", and the phone asks for T's decisions and P's decisions, sends `set_decision` for T with `design` "lead" and then with `done` `default`, sends `set_decision_default` for P with `merge` "lead", and sends `set_decision` with the type "wizard", `set_decision_default` with the value `default`, and `set_decision` for a worker thread
- **THEN** T's answer has the ten rows in order, with `question` "lead" not pinned and `done` "lead" pinned; P's answer has `question` "lead" and every other row at its default, none pinned
- **AND** the first two commands each call the store's thread decision function once, with (T, `design`, "lead") and (T, `done`, `default`), and the third calls the store's default function once with (P, `merge`, "lead"); each answers `command_result` ok
- **AND** the last three each answer `command_result` not ok with an error and call no store function
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-decisions.spec.ts -g "the phone reads and sets decision settings through the desktop's paths"`

## ADDED Requirements

### Requirement: No phone gets a Sub-thread cards row, and every phone gets the raising thread's label

The desktop SHALL send no `subthread_card` row in `thread_decisions` and `project_decisions`, to a phone of any version, and SHALL refuse `set_decision` and `set_decision_default` for `subthread_card`. The row of `question` SHALL carry the label "Other questions". A `pi-gui.decision` entry saved under `subthread_card` SHALL still go to a phone whose session version is 15 or more, unchanged; for an older phone the desktop SHALL leave it out and send every other entry as before. Every phone SHALL get the raising thread's label as `from` on a sub-thread card and on its question record.

#### Scenario: No phone gets a Sub-thread cards row, and every phone gets the raising thread's label

- **WHEN** a phone view host has a project P and a task lead thread T in a worktree of P, with every type at its default; T's reviewer R (link role `reviewer`) has an open `select` card r1 "Allow a forced git command?"; T's transcript holds a `pi-gui.decision` entry for `subtask_question`, one for `subthread_card` with the label "Sub-thread cards" decided by the lead, and a question record of r1 with the label "Reviewer"; and a phone at version 15 asks for T's decisions and P's decisions, sends `set_decision` for T with `subthread_card` "lead", and opens T
- **THEN** T's answer and P's answer each have ten rows, the first row is `question` "Other questions" "ask", and no row is `subthread_card`
- **AND** the command calls no store function and answers `command_result` not ok
- **AND** T's transcript for the phone has two entries of kind `decision`, with the types `subtask_question` and `subthread_card`, the second with the label "Sub-thread cards" and `decided_by` `lead`, and a question entry for r1 whose `from` is "Reviewer"; and T's cards are one card r1 whose `thread` is R and whose `from` is "Reviewer"
- **WHEN** the same is done for a phone at version 14
- **THEN** the rows and the command result are the same; T's transcript for the phone has exactly one entry of kind `decision`, of type `subtask_question`, and every other entry the same as at version 15; and the card r1 and its question entry still carry `from` "Reviewer"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-decisions.spec.ts -g "no phone gets a sub-thread cards row, and every phone gets the raising thread's label"`
