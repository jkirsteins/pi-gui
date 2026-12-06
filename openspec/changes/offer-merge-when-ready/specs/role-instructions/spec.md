## ADDED Requirements

### Requirement: The merge card is the user's go-ahead

The lead's Monitor instructions SHALL say that the app shows a merge card when the pull request is ready, that a `merge-approved` message counts as the user telling the lead to merge, and that the lead does not ask in prose whether to merge. The rule that the lead merges only on the user's word SHALL stay.

#### Scenario: Lead Monitor instructions

- **WHEN** the Monitor section of `plugins/lifecycle/prompts/lead.md` is read
- **THEN** it mentions `merge-approved` as the user telling the lead to merge, tells the lead not to ask in prose whether to merge, and still says to merge only when the user says so
- **Verified by:** `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead treats the merge card as the go-ahead and does not ask in prose"`
