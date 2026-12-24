## ADDED Requirements

### Requirement: The CI tag is shown as the Merge stage

The sidebar SHALL read a "[CI] <title>" thread title as the Merge stage with the CI flag set: the stage is "Merge", the badge reads "Merge", and the tag is not shown in the title. Other titles SHALL NOT have the CI flag.

#### Scenario: The CI tag is split off as Merge

- **WHEN** the stage title parser is given "[CI] Ship it", "[CI] TASK-9: Ship it", "[Merge] Ship it" and "[CIX] Ship it"
- **THEN** it returns `{ stage: "Merge", ciPending: true, title: "Ship it" }` for the first, the same plus the backlog task "TASK-9" for the second, `{ stage: "Merge", title: "Ship it" }` with no `ciPending` for the third, and `{ title: "[CIX] Ship it" }` for the fourth
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/stage-title.spec.ts --grep "ci tag is split off as merge"`
