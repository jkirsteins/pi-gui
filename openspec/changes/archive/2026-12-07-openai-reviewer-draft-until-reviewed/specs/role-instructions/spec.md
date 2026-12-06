## ADDED Requirements

### Requirement: The lead marks the pull request ready only after review

The lead's instructions SHALL keep the pull request a draft through the PR and review stages, and SHALL tell the lead to mark it ready with `gh pr ready` only after no blocking finding is open and the archive commit is pushed, right before it calls `set_stage` with monitor.

#### Scenario: Ready comes after review, not in the PR stage

- **WHEN** the lead's instructions are read
- **THEN** the PR section does not tell the lead to run `gh pr ready` and says the pull request stays a draft, and the Review section tells it to run `gh pr ready` after pushing the archive commit and before `set_stage` with monitor
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead marks the pull request ready only after review"`

### Requirement: The reviewer reviews one commit and only reports

The reviewer's instructions SHALL tell it to record the head commit it reviews at the top of the review log, to change no file other than the review log, and never to fix or rewrite code itself.

#### Scenario: Pinned commit and no edits

- **WHEN** the reviewer's instructions are read
- **THEN** they tell it to write the reviewed head commit SHA into the review log before its findings, and to edit no file except `.pi/task/review-log.md`
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the reviewer pins the reviewed commit and edits nothing but the review log"`

### Requirement: The reviewer states how each blocking finding was shown

The reviewer's instructions SHALL require every BLOCKING finding to say whether its reproduction was run (with the command and its result) or only reasoned from the code.

#### Scenario: Run or reasoned

- **WHEN** the reviewer's instructions are read
- **THEN** they require each BLOCKING finding to state whether its reproduction was run, with the command and result, or reasoned
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the reviewer says whether each blocking reproduction was run or reasoned"`

### Requirement: The reviewer reports a fallback model

The reviewer's instructions SHALL tell it to say in its report to the lead when its thread shows that it runs on the fallback model, and the lead's instructions SHALL tell the lead to pass that on to the user.

#### Scenario: Fallback is reported up

- **WHEN** the reviewer's and the lead's instructions are read
- **THEN** the reviewer is told to name the fallback model in its report when its thread says it runs on it, and the lead is told to tell the user that the review ran on the fallback model
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "a review on the fallback model is reported to the lead and the user"`
