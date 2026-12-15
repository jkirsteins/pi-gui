## MODIFIED Requirements

### Requirement: The lead leaves archiving to the app

The lead's instructions for the Done stage SHALL tell it to report how the task ended (what was merged, what was found, or what was dropped) and SHALL NOT tell it to ask the user about archiving, to call `archive_child_threads`, or to tell the user to archive the lead thread from the sidebar. They SHALL say that the user chooses whether to archive on the merge card or the Done card, and that the app archives the task when the lead's turn ends.

#### Scenario: Done step without archive questions

- **WHEN** the lead's Done instructions are read
- **THEN** they do not mention `archive_child_threads`, archiving worker threads, or archiving from the sidebar, and they contain "Done card", "merge card" and "Done and archive"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead's Done step leaves archiving to the app"`

#### Scenario: Done step reports how the task ended

- **WHEN** the lead's Done instructions are read
- **THEN** they tell the lead to report what was merged, what was found and what was dropped: the section contains the words "merged", "found" and "dropped", and contains `[Merged]`, `[Done]` and `[Closed]` so each report is tied to its ending
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead's Done step reports how the task ended"`

### Requirement: The lead picks how a task ends

The lead's section "Ending without merging" SHALL tell it to use `outcome: "completed"` when the goal was reached with nothing to merge, and `outcome: "closed"` (after `gh pr close` on an open pull request) when the task was dropped or its proof of concept failed. The lead SHALL call `set_stage` done without asking in prose, and never to get past a failing gate. The prompt and `set_stage` SHALL say the call is a proposal the user approves on the Done card, never a confirm step.

#### Scenario: Ending instructions in the lead prompt and tool

- **WHEN** the lead's instructions and the `set_stage` tool registered by the lifecycle extension are read
- **THEN** the lead's instructions contain `outcome: "completed"`, `outcome: "closed"`, `gh pr close`, the phrase "without asking" and the phrase "never to get past a failing gate"
- **AND** the "Ending without merging" section contains "only a proposal", "Done card", "merge card" and "never treat the task as done", and does not contain "no card is shown"
- **AND** the `set_stage` tool's description contains "Done card"
- **AND** the lead's "Ending without merging" and "Done" sections and the `set_stage` tool's description and its `outcome` and `reason` parameter descriptions do not contain the word "confirm" (any case)
- **AND** the `outcome` parameter's `enum` is exactly `["completed", "closed"]`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead proposes how a task ends and the user approves it on the Done card"`
