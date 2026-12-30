## MODIFIED Requirements

### Requirement: A merge the user did not approve is announced once

When `set_stage` to done finds the pull request merged, and the saved approval for it is marked as made by the lead or by another agent, the lifecycle plugin SHALL announce the merge once per pull request, also after a restart. For the lead's own approval, when a Done card follows, it SHALL put the merge line in that card's heading and mark the card `alwaysNotify`. Otherwise it SHALL emit `pi-gui:merge-notice` with the merge line. Other merges SHALL not be announced.

#### Scenario: A lead-decided merge puts its merge line in the first Done card

- **WHEN** a task lead with no decision host, whose state holds a merge approval for PR #21 marked as made by the lead, calls `set_stage` to done with the summary "Ships it.\nMore detail." while `gh` reports PR #21 merged and the base is `main`, and the Done card is closed with no answer
- **AND** the lead calls `set_stage` to done again and the Done card is closed with no answer again
- **AND** a new instance of the lifecycle plugin is loaded on the same worktree, as after a restart, and calls `set_stage` to done once more
- **THEN** no `pi-gui:merge-notice` event is emitted
- **AND** the first Done card's title starts with the line "PR #21 merged into main by the lead's decision. Ships it. Mark ship it done?" and its dialog options hold `alwaysNotify: true`
- **AND** the second and third Done cards' titles start with the line "PR #21 merged. Mark ship it done?" and their dialog options hold no `alwaysNotify`

#### Scenario: A lead-decided merge with Done on Lead decides sends one merge notice

- **WHEN** a task lead with a host that answers `merge` and `done` as "lead" settles in monitor while PR #21 is ready and has no open blocking finding, then `gh` reports PR #21 merged and the lead calls `set_stage` to done with the summary "Ships it." and a valid `lead_decisions.done` entry, then calls `set_stage` to done again
- **THEN** no event `pi-gui:merge-notice` is emitted after the settle, no card is shown, and exactly one is emitted in all, with `{ "sessionId": "s", "body": "PR #21 merged into main by the lead's decision. Ships it." }`

#### Scenario: A workflow merge sends one merge notice

- **WHEN** a subtask lead's merge card for PR #21 is answered "Merge, keep open" by an agent, then `gh` reports PR #21 merged, the lead calls `set_stage` to done with the summary "Ships it.", the Done card is closed with no answer, and the lead calls `set_stage` to done again
- **THEN** exactly one `pi-gui:merge-notice` event is emitted, before the first Done card, with `{ "sessionId": "s", "body": "PR #21 merged into main by the workflow lead's decision. Ships it." }`
- **AND** both Done cards' titles start with the line "PR #21 merged. Mark ship it done?" and their dialog options hold no `alwaysNotify`

#### Scenario: A merge the user approved is not announced

- **WHEN** a task lead in monitor gets the merge card for PR #21, the user picks "Merge, keep open", `gh` then reports PR #21 merged and the lead calls `set_stage` to done
- **AND** a second task lead with no saved merge approval calls `set_stage` to done while `gh` reports PR #21 merged, and the Done card is approved
- **THEN** neither lead emits a `pi-gui:merge-notice` event, and the second lead's Done card title starts with the line "PR #21 merged. Mark ship it done?" and its dialog options hold no `alwaysNotify`
