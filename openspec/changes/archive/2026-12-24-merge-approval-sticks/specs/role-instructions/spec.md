## ADDED Requirements

### Requirement: The lead keeps a merge approval until the pull request is merged

The lead's Merge instructions SHALL say that a merge approval stands until the pull request is merged and that the lead never asks the user again. When the merge is blocked (behind its base, conflicts, or a failing or running check), the lead SHALL have the PR Babysitter merge the base branch in and fix it, wait, and then merge. If the user told the lead to wait after the approval, the lead SHALL NOT merge until the user says so again.

#### Scenario: Blocked merges are fixed, then merged without asking again

- **WHEN** the Merge section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** it says a merge approval stands until the pull request is merged and to never ask the user again
- **AND** it names `BEHIND`, says to have the PR Babysitter merge the base branch in, and says to merge after the fix without asking again
- **AND** it says that if the user told the lead to wait after the approval, the lead does not merge until the user says so again
- **AND** it still says to merge only when the user says so
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead keeps a merge approval until merged and fixes blockers before merging"`
