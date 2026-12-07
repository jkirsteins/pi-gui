## MODIFIED Requirements

### Requirement: The lead leaves archiving to the app

The lead's instructions for the Done stage SHALL tell it to report how the task ended (what was merged, what was found, or what was dropped) and SHALL NOT tell it to ask the user about archiving, to call `archive_child_threads`, or to tell the user to archive the lead thread from the sidebar. They SHALL say that the app offers the user to archive the task when the lead's turn ends.

#### Scenario: Done step without archive questions

- **WHEN** the lead's Done instructions are read
- **THEN** they do not mention `archive_child_threads`, archiving worker threads, or archiving from the sidebar, and they say the app offers to archive the task
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead's Done step leaves archiving to the app"`

#### Scenario: Done step reports how the task ended

- **WHEN** the lead's Done instructions are read
- **THEN** they tell the lead to report what was merged, what was found and what was dropped: the section contains the words "merged", "found" and "dropped", and contains `[Merged]`, `[Done]` and `[Closed]` so each report is tied to its ending
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead's Done step reports how the task ended"`

## REMOVED Requirements

### Requirement: The lead closes a task without merging only when the user decides it

**Reason**: There are now two ways to end without merging, and the lead moves to done on its own without a confirm card. The rule is restated for all three endings.

**Migration**: Replaced by "The lead picks how a task ends". Test "the lead closes a task without merging only when the user decides it" is replaced by "the lead picks one of three endings and moves to done without asking".

## ADDED Requirements

### Requirement: The lead picks how a task ends

The lead's instructions SHALL have a section "Ending without merging" that tells the lead to end with `outcome: "completed"` when the goal was reached with nothing to merge, and with `outcome: "closed"` (after `gh pr close` on an open pull request) when the user dropped the task or its proof of concept failed. The lead SHALL move to done without asking, never to get past a failing gate. Neither the lead's instructions nor `set_stage` SHALL mention a confirm step for ending a task.

#### Scenario: Ending instructions in the lead prompt and tool

- **WHEN** the lead's instructions and the `set_stage` tool registered by the lifecycle extension are read
- **THEN** the lead's instructions contain `outcome: "completed"`, `outcome: "closed"`, `gh pr close`, the phrase "without asking" and the phrase "never to get past a failing gate"
- **AND** the lead's "Ending without merging" and "Done" sections and the `set_stage` tool's description and its `outcome` and `reason` parameter descriptions do not contain the word "confirm" (any case)
- **AND** the `outcome` parameter's `enum` is exactly `["completed", "closed"]`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead picks one of three endings and moves to done without asking"`
