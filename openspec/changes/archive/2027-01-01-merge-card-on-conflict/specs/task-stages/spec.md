# Spec Delta

## ADDED Requirements

### Requirement: A conflicting pull request is offered for merging before its checks pass

The plugin SHALL offer the merge card of a ready pull request also for one that is open, not a draft, conflicts with its base, and has a pending required check and no failed one. This card's body SHALL say, before the summary, that the pull request conflicts with its base and that its required checks have not passed on this commit. When GitHub does not know yet whether there is a conflict, or the checks cannot be read, no card SHALL show, and the next re-check looks again.

#### Scenario: A conflicting pull request whose checks did not run gets the merge card

- **WHEN** a lead in the monitor stage with task name "ship it", summary "Ships it." and a UI settles while the fake `gh` prints PR #21 as open, not a draft and CONFLICTING, with one required check that GitHub has not reported, and the card is answered "Merge, keep open"
- **AND** the same is done in a fresh worktree for a lead with the flag `pi-gui-workflow-lead`
- **THEN** in both, one card was shown, with the decision type `merge`; its first line is "PR #21 is ready. Merge it?" and the rest, trimmed, is exactly "This pull request conflicts with its base branch, and its required checks have not passed on this commit.", a blank line and "Ships it."
- **AND** before the answer, the session name is "[CI] ship it" and no merge queue join was emitted
- **AND** after the answer, one join for PR #21 was emitted and the task state records the merge approval `{ pr: 21, archive: false }`

#### Scenario: Without a known conflict, or with a failed check, the card waits

- **WHEN** a lead in the monitor stage with a UI settles once for each of these answers of the fake `gh` about PR #21, which is open, not a draft and CONFLICTING with one required check not reported unless said otherwise: that check failed and a second required check is not reported; a draft; the required checks cannot be read; MERGEABLE; UNKNOWN
- **AND** then `gh` prints it as CONFLICTING with that check not reported, and the `lifecycle-merge-check` command runs in the idle lead
- **THEN** no card was shown before the command, and exactly one after it
