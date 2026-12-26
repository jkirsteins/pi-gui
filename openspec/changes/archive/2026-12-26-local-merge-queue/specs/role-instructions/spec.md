## MODIFIED Requirements

### Requirement: The merge card is the user's go-ahead

The lead's Merge instructions SHALL say that the app shows a merge card when the pull request is ready, that a Merge choice puts the task in the merge queue, that the user typing "merge" means calling `join_merge_queue`, and that the lead does not ask in prose whether to merge. The rule that the lead merges only after the user's approval SHALL stay.

#### Scenario: Lead Monitor instructions

- **WHEN** the Merge section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** it says a Merge choice on the merge card puts the task in the merge queue, names `join_merge_queue` for the user typing "merge", tells the lead not to ask in prose whether to merge, and still says to merge only after the user approved it
- **AND** it does not contain "merge-approved"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead treats the merge card as the go-ahead and does not ask in prose"`

## ADDED Requirements

### Requirement: The lead merges only at the head of the merge queue

The lead's Merge instructions SHALL say to merge only after a pi-gui message says the task is at the head of the merge queue and names the tested commit. On the update message the PR Babysitter merges the base in and the lead names the fixed conflicts. The merge checks the base tip with `git ls-remote`, then runs `gh pr merge --merge --match-head-commit`. After an eject the lead has the cause fixed without a new approval. After an eject or `merge-queue-left` it SHALL NOT merge.

#### Scenario: The lead's merge steps follow the merge queue

- **WHEN** the Merge section of `plugins/lifecycle/prompts/lead.md` and the whole of `plugins/lifecycle/prompts/workflow-lead.md` are read
- **THEN** the Merge section says to merge only after a pi-gui message says the task is at the head of the merge queue, and never on the user's word alone
- **AND** it says that on the update message the PR Babysitter merges the base branch in, never by a rebase, that a behaviour fix goes to the implementer, and that the lead tells the user in the thread which conflicts were fixed
- **AND** its merge steps contain `git ls-remote origin refs/heads/` before `gh pr merge <number> --merge --match-head-commit <sha>`, and say not to merge when the base tip differs from the one in the message
- **AND** it says that after pi-gui ejects the task from the head, the task stays approved, the PR Babysitter (or the implementer for a behaviour fix) fixes the cause, the lead does not merge and does not ask the user to approve again, and pi-gui puts the task back in the queue by itself when the pull request is ready
- **AND** it says that after a `merge-queue-left` message the lead does not merge, and that a user who wants to stop a queued merge uses "Leave queue"
- **AND** `workflow-lead.md` says that pi-gui puts the task in the merge queue on the standing approval, that the lead merges with the Merge section's steps when the queue says so, and that the lead reports an eject to the workflow thread with `send_message_to_thread`, and it does not contain "merge-approved"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead merges only at the head of the merge queue"`

### Requirement: The babysitter updates the branch only for conflicts or when the lead asks

The PR Babysitter's instructions SHALL say to merge the base branch into the branch only when there are conflicts or when the lead asks for it, and not only because the base moved. The rules to never rebase and never force-push SHALL stay.

#### Scenario: Babysitter branch step

- **WHEN** `plugins/lifecycle/prompts/babysitter.md` is read
- **THEN** its Branch step says to merge the base branch in when there are conflicts or when the lead asks, and says not to do it only because the base branch moved, because the merge queue updates the branch once at the head
- **AND** it still says never to rebase and never to force-push
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the babysitter updates the branch only for conflicts or when the lead asks"`

## REMOVED Requirements

### Requirement: The lead keeps a merge approval until the pull request is merged

**Reason**: The merge queue now holds the approval and tells the lead when to merge. The lead no longer merges a blocked pull request after a fix on its own.

**Migration**: See "The lead merges only at the head of the merge queue" in this spec and the `merge-queue` capability.
