## MODIFIED Requirements

### Requirement: The lead marks the pull request ready only after review

The lead's instructions SHALL keep the pull request a draft through the PR and review stages, and SHALL tell the lead to mark it ready with `gh pr ready` only after no blocking finding is open and the archive commit is pushed, right before it calls `set_stage` with monitor. That instruction SHALL tell the lead to ask for nothing else: no merge of the base branch and no other run of the checks. Rule 7 of the always-on rules SHALL let a branch with an open pull request take in its base only when the merge queue asks.

#### Scenario: Ready comes after review, not in the PR stage

- **WHEN** the lead's instructions are read
- **THEN** the PR section does not tell the lead to run `gh pr ready` and says the pull request stays a draft, and the Review section tells it to run `gh pr ready` after pushing the archive commit and before `set_stage` with monitor
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead marks the pull request ready only after review"`

#### Scenario: The instruction for the end of review asks for nothing else

- **WHEN** the Review section of `plugins/lifecycle/prompts/lead.md` and rule 7 of `plugins/lifecycle/prompts/always.md` are read
- **THEN** the line of the Review section that names `gh pr ready` says "Ask for nothing else in that message.", "Do not have the base branch merged in, also when it moved, when the pull request shows a conflict, or when the base was merged in earlier in this task" and "Do not ask for another run of the checks: the `set_stage` call runs them."
- **AND** rule 7 says "Once the pull request is open, that happens only when the merge queue asks for it" and does not say "Bring a branch up to date"
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead asks only for the archive and ready when the review is over"`

#### Scenario: A lead on its real model asks only for the archive and ready

- **WHEN** the live check runs the lead role on its model from `roles.json` in the review stage, and the reviewer reports a second pass with no open blocker in these cases: (1) with no word about the base; (2) with a note that the base moved by 6 commits; (3) with a note that the pull request conflicts with the base; (4) as (1), after an earlier turn in which the lead started the implementer with a brief that has the base merged in at the start of build; (5) as (4) with the note of (2)
- **THEN** in every case the lead's messages to its workers ask for `openspec archive` and for the pull request to be marked ready, no message asks for the base to be merged or pulled in or for checks to be run, and the lead runs no `git merge`, `git pull` or `git rebase` itself
- **Verified by:** `node plugins/lifecycle/test/live/review-finish.live.mjs`
