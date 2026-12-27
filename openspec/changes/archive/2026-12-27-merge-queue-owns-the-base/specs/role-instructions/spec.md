## RENAMED Requirements

- FROM: `### Requirement: The babysitter updates the branch only for conflicts or when the lead asks`
- TO: `### Requirement: The babysitter merges the base only for the merge queue's update`

## MODIFIED Requirements

### Requirement: The babysitter merges the base only for the merge queue's update

The PR Babysitter's instructions SHALL say to merge the base branch into the branch only when the lead passes on the merge queue's update, to resolve the conflicts and push, and to run no local checks for that update. They SHALL say never to merge the base at any other time, also not for conflicts. The rules to never rebase and never force-push SHALL stay. The lead's and the workflow lead's instructions SHALL say the same about the update, and that an approved merge joins the queue as soon as the pull request is open.

#### Scenario: Babysitter branch step

- **WHEN** `plugins/lifecycle/prompts/babysitter.md` is read
- **THEN** its Branch step says "Only when the lead passes on the merge queue's update", "merge the base branch into this branch, resolve the conflicts and push", "Run no local checks" and "Never merge the base branch in at any other time, also not for conflicts", and does not say "If there are conflicts, or the lead asks" or "run the task's checks"
- **AND** it still says never to rebase and never to force-push, its Ready step does not name conflicts, and its rule about re-running checks after a push says "except the merge queue's update"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the babysitter merges the base only for the merge queue's update, with no local checks"`

#### Scenario: The lead has the base merged only on the queue's update message

- **WHEN** the Merge section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** it says "resolve conflicts and push, with no local checks: CI on the pushed commit is the check" and "A conflict with the base branch is fixed only on the merge queue's update message"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead has the base merged only on the merge queue's update message, with no local checks"`

#### Scenario: A workflow lead is told when its task joins the merge queue

- **WHEN** `plugins/lifecycle/prompts/workflow-lead.md` is read
- **THEN** it says "As soon as the pull request is open and not a draft and the review log has no open blocking finding, pi-gui puts the task in the merge queue" and "The queue merges it only when every check passed on a commit that holds the latest base", and does not say "has no conflicts"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "a workflow lead is told that its task joins the merge queue as soon as the pull request is open"`
