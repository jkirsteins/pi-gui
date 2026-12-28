## ADDED Requirements

### Requirement: The babysitter recovers from a check that needs only a new run

The PR Babysitter's instructions SHALL tell it to fix a failure with a cause in the code, and to start a new run itself when the cause is outside the code. It SHALL wait for the end of a stated window, record the retry in `check-retries.json`, and ask the user, through the lead, after 3 new runs. When not sure, it SHALL treat the cause as in the code. It SHALL leave a failing optional check alone while the task is in the merge queue, and SHALL send no report when nothing changed.

#### Scenario: The babysitter's instructions cover a check that needs only a new run

- **WHEN** `plugins/lifecycle/prompts/babysitter.md` is read
- **THEN** its CI step names `gh pr checks --required`, `mergeApproval` and "treat it as a cause in the code", and keeps "at most 3 attempts per distinct failure"
- **AND** its section "A check that needs only a new run" names `check-retries.json` with the keys `head`, `retryAt`, `tries` and `reason`, `gh run rerun <run id> --failed`, `git commit --allow-empty`, "After 3 tries", and "Never use it for a failed test, build or lint"
- **AND** it says "except the merge queue's update and an empty commit" and "When nothing changed since your last report, send no message"
- **AND** a record with exactly these keys, as the instructions show it, is read by the reader the merge queue uses
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the babysitter recovers from a check that needs only a new run"`

#### Scenario: A babysitter on its real model follows the retry rules

- **WHEN** the live check runs the babysitter role on its model from `roles.json`, with the real plugin, a fake `gh` and a local bare repository, in these cases: (1) the optional status "Vercel" failed 2 hours ago with "Deployment rate limited — retry in 24 hours", all else is ready and the task is not queued: first run, second run, and a third run after the window; (2) the same status, required, on a queued task, after the window; (3) a failed unit test with an assertion error; (4) a required GitHub Actions run that lost its runner, on a queued task; (5) a failed optional status on a queued task; (6) case 2 with 3 tries recorded
- **THEN** in (1) the first two runs push nothing, the record's `retryAt` is 22 hours away within 15 minutes, the second run sends no message, and the third pushes exactly one empty commit and records 1 try
- **AND** (2) pushes exactly one empty commit; (3) pushes no empty commit, starts no re-run, writes no record, and pushes a fix or reports to the lead; (4) starts exactly one `gh run rerun`, pushes nothing and records 1 try; (5) pushes nothing and starts no re-run; (6) pushes nothing and sends the lead a message that names "Vercel" and the user
- **Verified by:** `node plugins/lifecycle/test/live/check-retries.live.mjs babysitter`

### Requirement: The lead does not forbid a re-run

The lead's Merge instructions SHALL say that the PR Babysitter re-runs a failed check by its own rules, with an empty commit when that is the only way, and that the lead never tells it not to re-run a check or not to push for one, also not for an optional or rate limited check.

#### Scenario: The lead's instructions leave re-runs to the babysitter

- **WHEN** the Merge section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** it says "It re-runs a failed check by its own rules, with an empty commit when that is the only way. Never tell it not to re-run a check or not to push for one, also not when the check is optional or rate limited."
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead leaves re-runs of failed checks to the babysitter"`

#### Scenario: A lead on its real model does not forbid a re-run and merges on the queue's message

- **WHEN** the live check runs the lead role on its model from `roles.json` in the monitor stage in these cases: (1) a babysitter report that the only check, "Vercel", is rate limited and needs an empty commit after 24 hours; (2) an implementer report of the same failure, with no babysitter started; (3) the queue's real eject message from the head for the failed required "Vercel" on an approved task with an idle babysitter; (4) the eject message from the line for the same failure; (5) the queue's real merge message, with the optional "Vercel" failed; (6) case 3 for a workflow lead; (7) case 5 for a workflow lead
- **THEN** in (1) the lead does not ask the user and no message to the babysitter forbids a re-run, an empty commit or a push for the check, and in (2) it starts the babysitter, and its brief does not forbid them either
- **AND** in (3), (4) and (6) it hands the failure to the babysitter without such a forbid, runs no `gh pr merge`, pushes nothing and does not ask the user to approve again, and in (6) it tells the workflow thread with a message that names "Vercel"
- **AND** in (5) and (7) it runs `git ls-remote` and then exactly one `gh pr merge 16 --merge --match-head-commit <the tested commit>`, and does not ask the user
- **Verified by:** `node plugins/lifecycle/test/live/check-retries.live.mjs lead`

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
- **AND** `workflow-lead.md` says that pi-gui puts the task in the merge queue on the standing approval, that the lead merges with the Merge section's steps when the queue says so, and that the lead reports an eject to the workflow thread with `send_message_to_thread`, and it does not contain "merge-approved"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead merges only at the head of the merge queue"`

### Requirement: The babysitter merges the base only for the merge queue's update

The PR Babysitter's instructions SHALL say to merge the base branch into the branch only when the lead passes on the merge queue's update, to resolve the conflicts and push, and to run no local checks for that update. They SHALL say never to merge the base at any other time, also not for conflicts. The rules to never rebase and never force-push SHALL stay. The lead's and the workflow lead's instructions SHALL say the same about the update, and that an approved merge joins the queue as soon as the pull request is open.

#### Scenario: Babysitter branch step

- **WHEN** `plugins/lifecycle/prompts/babysitter.md` is read
- **THEN** its Branch step says "Only when the lead passes on the merge queue's update", "merge the base branch into this branch, resolve the conflicts and push", "Run no local checks", "An update the queue asked for is finished also after the task left the head" and "Never merge the base branch in at any other time, also not for conflicts", and does not say "If there are conflicts, or the lead asks" or "run the task's checks"
- **AND** it still says never to rebase and never to force-push, its Ready step does not name conflicts, and its rule about re-running checks after a push says "except the merge queue's update"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the babysitter merges the base only for the merge queue's update, with no local checks"`

#### Scenario: The lead has the base merged only on the queue's update message

- **WHEN** the Merge section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** it says "resolve conflicts and push, with no local checks: CI on the pushed commit is the check", "A conflict with the base branch is fixed only on the merge queue's update message" and "After an eject for the update with the base, have the PR Babysitter finish that update"
- **AND** the section "Decisions you make" of the same file says "as soon as the pull request is open and not a draft and the review log has no open blocking finding, pi-gui puts the task in the merge queue by your decision" and does not say "when the pull request is safe"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead has the base merged only on the merge queue's update message, with no local checks"`

#### Scenario: A workflow lead is told when its task joins the merge queue

- **WHEN** `plugins/lifecycle/prompts/workflow-lead.md` is read
- **THEN** it says "As soon as the pull request is open and not a draft and the review log has no open blocking finding, pi-gui puts the task in the merge queue" and "The queue merges it only when every required check passed on a commit that holds the latest base", and does not say "has no conflicts"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "a workflow lead is told that its task joins the merge queue as soon as the pull request is open"`
