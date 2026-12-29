# transcript-event-boxes Specification

## Purpose

Show transcript events (questions, decisions, thread messages and system notes) as collapsed boxes coloured by kind, so the user can tell them apart and see a failed or refused call without opening it.

## Requirements

### Requirement: Transcript events share one collapsible color-coded box

The desktop timeline SHALL draw each event the scenario lists as one shared box of the kind `thread`, `decision`, `question` or `system`. It SHALL start collapsed, with its kind's icon, a label and a one-line preview. A click on its header SHALL show or hide the full content. Each kind SHALL have its own background color, in light and in dark theme. Other custom messages and tool calls SHALL be drawn as before.

#### Scenario: Every event is a collapsed box of its kind

- **WHEN** the user opens a saved thread that holds one of each: a thread message, a `pi-gui.decision` entry, a `workflow-answer` message, a question record answered with "Blue", one custom message of each of the types `lifecycle`, `lifecycle-model-fallback`, `lifecycle-model-switch`, `merge-queued`, `merge-not-yet`, `merge-queue-left`, `pi-gui-thread-stopped`, `pi-gui:pause-cut`, `pi-gui:pause-resumed`, `pi-gui:disk-resumed` and `pi-gui:runtime-interrupted`, one successful call of each of the seven tools (the `answer_subtask_question` call has no entry that names it), a custom message of the type `my-extension`, and a `read` call
- **THEN** the transcript has exactly 22 `[data-event-kind]` elements, each with an icon, the label design.md decision 3 gives it, and a non-empty preview, and each header button has `aria-expanded="false"`
- **AND** their `data-event-kind` is `thread` for the thread message, `send_message_to_thread`, `create_child_thread` and `start_thread`; `decision` for the decision entry, the workflow answer, `answer_subtask_question`, `amend_contract` and `update_epic_plan`; `question` for the question record; and `system` for `set_stage` and the eleven other custom messages
- **AND** the preview of the `send_message_to_thread` box is the first line of the sent message, and its second line is not shown; after a click on the header the second line is shown, and after a second click it is not
- **AND** the `my-extension` message is a `timeline-custom-message` element with its full text shown, the `read` call is a `.timeline-tool` element, and neither is inside a `[data-event-kind]` element
- **AND** with the theme mode "light", and again with "dark", the computed background colors of a `thread`, a `decision`, a `question` and a `system` box are four different colors
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/transcript-event-boxes.spec.ts -g "every event is a collapsed box of its kind"`

### Requirement: Event box text is readable in every theme preset

Each kind's background SHALL come from the theme preset's own colors. The label and the preview SHALL have a contrast of at least 4.5 to 1 on it.

#### Scenario: Event box text is readable in every preset

- **WHEN** the unit test derives the theme tokens of every preset in light and in dark
- **THEN** in each, `--text-strong` and `--muted-strong` have a contrast of at least 4.5 on each of `--event-thread-bg`, `--event-decision-bg`, `--event-question-bg` and `--event-system-bg`, and those four values differ from each other
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/theme.spec.ts -g "event box text is readable in every preset"`

### Requirement: A call that did not do its work shows why without a click

The box of an outgoing call SHALL show "Not done" and the reason while collapsed when the call's result is an error or its details hold an `error` text. A long reason SHALL be cut to four lines until the box is expanded.

Why: these tools answer a refusal with normal text, so without a mark a failed call looks like one that worked.

#### Scenario: A failed call shows its reason while collapsed

- **WHEN** the user opens a saved thread with three calls: `send_message_to_thread` whose result has `details.error` "Unknown thread: t9", `create_child_thread` whose result is an error with the text "No worktree", and `set_stage` whose result has a `details.error` of ten lines, "Gate line 1" to "Gate line 10"
- **THEN** each of the three boxes has `aria-expanded="false"` on its header and shows "Not done", and the first shows "Unknown thread: t9" and the second "No worktree"
- **AND** the third shows "Gate line 1" to "Gate line 4" within its visible area and "Gate line 5" to "Gate line 10" outside it, and after a click on its header "Gate line 10" is within its visible area
- **Verified by:** `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/transcript-event-boxes.spec.ts -g "a failed call shows its reason while collapsed"`

### Requirement: Outgoing tools mark a call that did not do its work

`answer_subtask_question`, `update_epic_plan`, `set_stage` and `amend_contract` SHALL put the text of their reply in `details.error` whenever the call did not do what it was asked: the question was not answered, the plan was not changed, the stage or its summary was not saved, or the amendment was not recorded. A user who declines the card counts as such a call. A call that did its work SHALL have no `details.error`. The reply text SHALL stay the same.

#### Scenario: Workflow tools mark a refused call

- **WHEN** the unit test calls `answer_subtask_question` once with a question that is not open and once with one that is, and `update_epic_plan` once with a change the user declines and once with one the user approves
- **THEN** the first call of each tool has a `details.error` equal to its reply text, and the second call of each has none
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-tool-results.spec.ts -g "workflow tools mark a refused call"`

#### Scenario: Lifecycle tools mark a refused call

- **WHEN** a task lead calls `set_stage` to build with a script gate that fails, then with gates that pass and a card the user declines, then with a card the user approves; and in review calls `amend_contract` with a card the user declines, then with one the user approves
- **THEN** the two `set_stage` calls that did not move the stage and the declined `amend_contract` call each have a `details.error` equal to their reply text, and the two approved calls have none
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/tool-errors.test.ts "lifecycle tools mark a refused call"`
