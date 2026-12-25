## ADDED Requirements

### Requirement: The phone stage follows a merged pull request

The `stage` of a projected thread summary SHALL be the lowercased stage that `shownStage` returns for the thread's title stage and its session's pull request list, so the phone shows the same pill as the desktop sidebar.

#### Scenario: A lead with a merged pull request is projected as merged

- **WHEN** the projection is built from a state with a thread titled "[Merge] Land it" whose session lists one merged pull request, and a thread titled "[Merge] Keep it" whose session lists one open pull request
- **THEN** the summary of "Land it" has stage "merged" and title "Land it"
- **AND** the summary of "Keep it" has stage "merge"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts --grep "a lead with a merged pull request is projected as merged"`
