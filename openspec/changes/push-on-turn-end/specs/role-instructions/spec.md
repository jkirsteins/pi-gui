## ADDED Requirements

### Requirement: The always-push rule describes the turn-end push

The always-push rule in `plugins/lifecycle/prompts/always.md` SHALL say that when a turn ends the plugin commits what is left in the worktree (only at the end of a turn of a role that edits files), pushes the worktree's commits and pushes the primary checkout's commits, that agents still commit and push themselves as before, and that a push the plugin cannot make goes to the task lead, who asks the user.

#### Scenario: The always-push rule names the turn-end push

- **WHEN** rule 6 of `plugins/lifecycle/prompts/always.md` is read
- **THEN** it says that when a turn ends the plugin commits the worktree's uncommitted work for roles that edit files (not for the lead or the reviewer), pushes the worktree's commits for every role and pushes the primary checkout's commits, that agents still commit and push themselves, and that a push the plugin cannot make goes to the lead, who asks the user, and not to the user from a worker
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the always-push rule says the plugin pushes at turn end and agents still push"`

### Requirement: The backlog instructions say backlog commits are pushed

The backlog instructions (`plugins/lifecycle/prompts/backlog.md`) SHALL say that the backlog tools commit in the primary checkout and that the plugin pushes those commits when the turn ends.

#### Scenario: The backlog instructions say backlog commits are pushed

- **WHEN** `plugins/lifecycle/prompts/backlog.md` is read
- **THEN** the line about the backlog tools says they commit in the primary checkout and that the plugin pushes those commits when the turn ends
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the backlog instructions say the plugin pushes backlog commits at turn end"`

### Requirement: The designer leaves commits to the plugin

The designer's instructions SHALL keep "Do not run git commit" and SHALL say that the plugin commits and pushes what the designer wrote when its turn ends, instead of saying that the implementer commits the change.

#### Scenario: The designer leaves commits to the plugin

- **WHEN** `plugins/lifecycle/prompts/designer.md` is read
- **THEN** it still says "Do not run git commit", says the plugin commits and pushes what the designer wrote when its turn ends, and no longer says the implementer commits the change
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the designer leaves commits to the plugin at turn end"`

### Requirement: The lead asks the user about work the plugin could not push

The lead's instructions SHALL say that when a report arrives that work could not be pushed at the end of a turn, the lead asks the user how to proceed with `ask_user` and retries, merges or discards nothing before the answer. They SHALL say that the lead calls `clear_push_hold` only after the answer has been carried out, and keeps the hold when the user chooses to leave the work local.

#### Scenario: The lead's instructions handle a push report

- **WHEN** `plugins/lifecycle/prompts/lead.md` is read
- **THEN** its section on work the plugin could not push says to ask the user with `ask_user`; to retry, merge or discard nothing before the answer; how the answer is carried out; to call `clear_push_hold` with the checkout, branch and the user's answer only after the answer has been carried out; that the plugin never clears a hold by itself; that holds are listed under Task state; and that when the user chooses to leave the work local the lead keeps the hold, which blocks the gates into pr, monitor and done until the user decides otherwise
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead asks the user about work the plugin could not push"`
