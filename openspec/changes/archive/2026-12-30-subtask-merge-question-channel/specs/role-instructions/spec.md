## MODIFIED Requirements

### Requirement: The lead merges only at the head of the merge queue

The lead's Merge instructions SHALL say to merge only after a pi-gui message says the task is at the head of the merge queue and names the tested commit, and to check the base tip before `gh pr merge --merge --match-head-commit`. On the update message the PR Babysitter SHALL merge the base in. After an eject the lead SHALL have the cause fixed, or the check re-run, without a new approval. After an eject or `merge-queue-left` it SHALL NOT merge.

#### Scenario: The lead's merge steps follow the merge queue

- **WHEN** the Merge section of `plugins/lifecycle/prompts/lead.md` and the whole of `plugins/lifecycle/prompts/workflow-lead.md` are read
- **THEN** the Merge section says to merge only after a pi-gui message says the task is at the head of the merge queue, and never on the user's word alone
- **AND** it says that on the update message the PR Babysitter merges the base branch in, never by a rebase, that a behaviour fix goes to the implementer, and that the lead tells the user in the thread which conflicts were fixed
- **AND** its merge steps contain `git ls-remote origin refs/heads/` before `gh pr merge <number> --merge --match-head-commit <sha>`, and say not to merge when the base tip differs from the one in the message
- **AND** it says that after pi-gui ejects the task from the head, the task stays approved, the PR Babysitter (or the implementer for a behaviour fix) fixes the cause, or re-runs the check when its cause is outside the code, the lead does not merge and does not ask the user to approve again, and pi-gui puts the task back in the queue by itself when the pull request is ready
- **AND** it says that after a `merge-queue-left` message the lead does not merge, and that a user who wants to stop a queued merge uses "Leave queue"
- **AND** `workflow-lead.md` says that the merge card is answered in the workflow thread and that only a Merge option on it approves the merge, that the lead merges with the Merge section's steps when the queue says so, and that the lead reports an eject to the workflow thread with `send_message_to_thread`, and it contains neither "merge-approved" nor "standing approval"

### Requirement: The babysitter merges the base only for the merge queue's update

The PR Babysitter's instructions SHALL say to merge the base branch into the branch only when the lead passes on the merge queue's update, to resolve the conflicts and push, and to run no local checks for that update. They SHALL say never to merge the base at any other time, also not for conflicts. The rules to never rebase and never force-push SHALL stay. The lead's instructions SHALL say the same about the update, and that a merge the lead decides joins the queue as soon as the pull request is open.

#### Scenario: Babysitter branch step

- **WHEN** `plugins/lifecycle/prompts/babysitter.md` is read
- **THEN** its Branch step says "Only when the lead passes on the merge queue's update", "merge the base branch into this branch, resolve the conflicts and push", "Run no local checks", "An update the queue asked for is finished also after the task left the head" and "Never merge the base branch in at any other time, also not for conflicts", and does not say "If there are conflicts, or the lead asks" or "run the task's checks"
- **AND** it still says never to rebase and never to force-push, its Ready step does not name conflicts, and its rule about re-running checks after a push says "except the merge queue's update"

#### Scenario: The lead has the base merged only on the queue's update message

- **WHEN** the Merge section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** it says "resolve conflicts and push, with no local checks: CI on the pushed commit is the check", "A conflict with the base branch is fixed only on the merge queue's update message" and "After an eject for the update with the base, have the PR Babysitter finish that update"
- **AND** the section "Decisions you make" of the same file says "as soon as the pull request is open and not a draft and the review log has no open blocking finding, pi-gui puts the task in the merge queue by your decision" and does not say "when the pull request is safe"

#### Scenario: A workflow lead is told when its task joins the merge queue

- **WHEN** `plugins/lifecycle/prompts/workflow-lead.md` is read
- **THEN** it says that the task joins the merge queue only after a Merge option on its merge card, and that the queue merges it only when every required check passed on a commit that holds the latest base
- **AND** it does not contain "As soon as the pull request is open"
