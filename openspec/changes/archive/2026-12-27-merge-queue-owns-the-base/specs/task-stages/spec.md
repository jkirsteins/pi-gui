## MODIFIED Requirements

### Requirement: Merge readiness rule

A pull request SHALL count as ready to merge when it is open, not a draft, and every reported check has finished as success, neutral or skipped. No reported checks counts as passed. `mergeable` and `mergeStateStatus` SHALL NOT change the result: the merge queue brings a branch that is behind its base or conflicts with it up to date when the task is at the head.

#### Scenario: What counts as ready to merge

- **WHEN** the readiness rule is given pull request JSON from `gh pr view --json state,isDraft,mergeable,mergeStateStatus,statusCheckRollup`
- **THEN** it is ready for: open, not draft, mergeable, no checks; open, not draft, mergeable, with one successful, one neutral and one skipped check; open, not draft, mergeable, `mergeStateStatus` CLEAN, no checks; and open, not draft, mergeable, `mergeStateStatus` BEHIND, no checks
- **AND** it is ready for: open, not draft, one successful check and mergeable CONFLICTING; the same with mergeable UNKNOWN; the same with no `mergeable` value
- **AND** it is not ready for each of: a draft; a draft with mergeable CONFLICTING; state CLOSED; state MERGED; mergeable CONFLICTING with one failing check; one failing check; one check still in progress; one commit status in state PENDING; JSON that does not parse
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/merge-ready.test.ts "pull request readiness"`
