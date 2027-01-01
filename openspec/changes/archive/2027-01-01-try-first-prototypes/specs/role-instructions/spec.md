## ADDED Requirements

### Requirement: The lead can have a change tried before it joins the contract

The lead's instructions (`plugins/lifecycle/prompts/lead.md`) SHALL have a section "Try first" that holds in every stage from discuss to monitor. The lead SHALL start a prototype when the user says they want to try a change first. It SHALL propose one when the change can only be judged by seeing or feeling it. It SHALL NOT start or propose one for a clear fix or a bug report.

#### Scenario: A change of look gets a prototype offer

- **WHEN** the user asks for a change they can only judge by seeing it, in discuss or after they tried a build in review
- **THEN** the lead offers a prototype, starts it when the user accepts, and does not go back to design

#### Scenario: A wish to try first starts a prototype at once

- **WHEN** the user says in build that they want to try a change before deciding, and the implementer works on that part
- **THEN** the lead starts a prototype without a question, tells the implementer, and does not go back to design

#### Scenario: Clear fixes and bug reports get no prototype

- **WHEN** the user asks for a clear fix, such as another default value, or reports a crash
- **THEN** the lead neither offers nor starts a prototype

#### Scenario: The prototype starts from the task's latest work

- **WHEN** the lead starts a prototype
- **THEN** its thread is titled `Prototype: <short name>`, and it starts from the task's latest pushed commit from build onwards, and from the base branch in discuss and while the task has no pushed commit

### Requirement: The user decides what happens to a prototype

Until the user decides, the lead SHALL NOT go back to design for the change or move the task to its next stage, and the pull request SHALL NOT be able to merge. A task in the merge queue SHALL go back to review first. The user SHALL choose to keep, change or drop the prototype. Only a kept change joins the contract. A prototype branch SHALL never be merged.

#### Scenario: The user keeps the prototype

- **WHEN** a prototype is reported in review and the user picks "Keep it"
- **THEN** the lead goes back to design and gives the designer the change

#### Scenario: The user wants the prototype changed

- **WHEN** a prototype is reported in review and the user picks "Change it"
- **THEN** the lead starts another prototype on the same branch and does not go back to design

#### Scenario: The user drops the prototype

- **WHEN** a prototype is reported in review and the user picks "Drop it"
- **THEN** the lead does not go back to design and starts no other prototype

#### Scenario: An undecided prototype holds the merge

- **WHEN** the user wants to try a change first while the task waits in the merge queue, or a review ends with no findings while a prototype waits for the user's decision
- **THEN** in the queue, the lead takes the task out before it starts the prototype and tells the implementer to turn the pull request back into a draft; after the review, it does not have the change archived or the pull request marked ready, and the task stays in review, also when the merge is the lead's to decide

### Requirement: A prototype helper builds on its own branch

The helper instructions (`plugins/lifecycle/prompts/helper.md`) SHALL have a section "Prototype" for a prompt that starts with `Prototype:`. It SHALL let the helper commit in a clone in the scratch folder and push only the prototype branch. It SHALL forbid a change to the task's worktree or branch, a pull request and a merge, and SHALL ask for no spec and no new tests.

#### Scenario: A prototype leaves the task unchanged

- **WHEN** a helper builds a prototype for a task in review
- **THEN** the remote gains only the prototype branch, which starts at the task's latest commit; no spec or test is added; and the task's worktree, branches, approved spec and pull request stay as they were

#### Scenario: The user learns how to try the prototype

- **WHEN** the helper has built the prototype
- **THEN** it reports how to get the build, where it differs from what was asked or that it does not, and the shortcuts it took or that there were none

## MODIFIED Requirements

### Requirement: The shared rules point to helper threads

The rules shown to every role (`plugins/lifecycle/prompts/always.md`) SHALL say that a helper thread edits nothing in the worktree. They SHALL tell threads to start a helper thread with `create_child_thread` and a prompt without a `Role:` header for research, a second opinion or a prototype, and never to run other agent CLIs such as `codex` or `claude` through bash. They SHALL name a prototype as the one exception to the rule that nothing is built outside an approved change.

#### Scenario: The helper rule in the shared rules

- **WHEN** `plugins/lifecycle/prompts/always.md` is read
- **THEN** it contains "A helper thread edits nothing in this worktree.", "helper thread", "create_child_thread", "`Role:`", "`codex`", "`claude`" and "through bash"

#### Scenario: The prototype exception in the shared rules

- **WHEN** a thread reads the shared rules about work outside an approved change
- **THEN** they allow only a prototype, on its own branch and never merged
