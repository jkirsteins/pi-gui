## ADDED Requirements

### Requirement: The lead's prompts call the stage Merge

The lead's instructions SHALL name the section for the stage `monitor` "Merge" and SHALL say that its `set_stage` id stays `monitor`. The workflow lead's instructions SHALL refer to that section as the Merge section. No prompt SHALL have a "Monitor" section or refer to one.

#### Scenario: Merge section with the monitor id

- **WHEN** `plugins/lifecycle/prompts/lead.md` and `plugins/lifecycle/prompts/workflow-lead.md` are read
- **THEN** `lead.md` has a `## Merge` section and no `## Monitor` section
- **AND** the Merge section has a line that says the stage is called Merge and that its `set_stage` id stays `monitor`
- **AND** `workflow-lead.md` contains "Merge section" and does not contain "Monitor section"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead's prompts call the monitor stage Merge"`

## MODIFIED Requirements

### Requirement: The lead stops the babysitter before merging

The lead's Merge instructions SHALL tell it, before running the merge, to stop the PR Babysitter with `stop_child_thread` unless it is idle.

#### Scenario: Merge steps

- **WHEN** the lead's Merge instructions are read
- **THEN** a merge step that comes before `gh pr merge` says to stop the PR Babysitter with `stop_child_thread` unless it is idle
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead stops the babysitter before merging"`

### Requirement: The merge card is the user's go-ahead

The lead's Merge instructions SHALL say that the app shows a merge card when the pull request is ready, that a `merge-approved` message counts as the user telling the lead to merge, and that the lead does not ask in prose whether to merge. The rule that the lead merges only on the user's word SHALL stay.

#### Scenario: Lead Monitor instructions

- **WHEN** the Merge section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** it mentions `merge-approved` as the user telling the lead to merge, tells the lead not to ask in prose whether to merge, and still says to merge only when the user says so
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead treats the merge card as the go-ahead and does not ask in prose"`

### Requirement: The lead writes the recap for the end-of-task cards

The lead's instructions SHALL tell the lead to pass a `summary` to `set_stage` when entering monitor and done, and to update it with another call if something changes. They SHALL say what it holds (what was achieved, the backlog task and the backlog changes, in at most 800 characters) and that the card already shows the pull request. The `summary` description of `set_stage` SHALL name monitor, done and the limit.

#### Scenario: The lead passes a short summary at monitor and done

- **WHEN** the lead's instructions are read and the lifecycle extension is loaded with a fake `pi` that records registered tools
- **THEN** the Review section's call with `stage: "monitor"` mentions a `summary`
- **AND** the Merge section contains "already shows the pull request", "one or two sentences", "the backlog task", "No backlog changes.", "800 characters" and "another `set_stage` call", and a call with `stage: "done"` that mentions a `summary`
- **AND** the Merge section does not contain "The card already shows the task name"
- **AND** the Ending without merging section mentions a `summary` for both `outcome: "completed"` and `outcome: "closed"`
- **AND** the `set_stage` tool has a `summary` property whose description contains "monitor", "done" and "800"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead passes a short summary at monitor and done"`
