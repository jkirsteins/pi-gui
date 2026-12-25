## ADDED Requirements

### Requirement: A merged pull request shows the Merged stage

The sidebar SHALL show the Merged badge for a thread whose title stage is not Done, Merged or Closed and whose session lists at least one merged pull request. In every other case it SHALL show the title stage, as today. The title and the lifecycle stage SHALL not change.

#### Scenario: The shown stage follows a merged pull request

- **WHEN** `shownStage` is called with these title stages and pull request lists
- **THEN** it returns "Merged" for "Merge", "Ready" and "Review" with a list holding one merged pull request, and "Merged" for "Merge" with a list holding a closed and a merged pull request
- **AND** it returns "Merge" for "Merge" with an unknown list, an empty list, a list with one open, one draft, or one closed pull request
- **AND** it returns "Done", "Merged" and "Closed" unchanged for those stages with a list holding one merged pull request
- **AND** it returns no stage for no title stage with a list holding one merged pull request
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/stage-title.spec.ts --grep "a merged pull request shows the merged stage"`

#### Scenario: The sidebar shows Merged for a lead whose pull request is merged

- **WHEN** the real Electron app shows two lifecycle task worktrees, one with a thread titled "[Merge] Land the fix" whose branch `gh pr list` reports as one MERGED pull request, and one with a thread titled "[Merge] Keep the fix" whose branch `gh pr list` reports as one OPEN pull request
- **THEN** the "Land the fix" row shows a `.session-row__stage--merged` badge reading "Merged" with `aria-label` "Stage: Merged", and no `.session-row__stage--merge` badge
- **AND** the "Keep the fix" row shows a `.session-row__stage--merge` badge reading "Merge"
- **AND** neither row's visible title text contains "[Merge]"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge --grep "a merged pull request shows the merged badge"`
