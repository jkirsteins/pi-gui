## ADDED Requirements

### Requirement: The Merge stage is shown as a Merge badge, also for old Monitor titles

The sidebar SHALL read a "[Merge] <title>" thread title like the other stage tags and draw a neutral stage badge reading "Merge", labelled "Stage: Merge". It SHALL read an old "[Monitor] <title>" title the same way: the stage is "Merge", the badge reads "Merge", and the tag is not shown in the title. No badge SHALL read "Monitor".

#### Scenario: Merge and old Monitor tags are both parsed as Merge

- **WHEN** the stage title parser is given "[Merge] Ship it", "[Monitor] Ship it" and "[Monitor] TASK-9: Ship it"
- **THEN** it returns the stage "Merge" and the title "Ship it" for all three, and the backlog task "TASK-9" for the third
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/stage-title.spec.ts --grep "merge and old monitor tags are split off as merge"`

#### Scenario: Merge badge for new and old titles

- **WHEN** threads titled "[Merge] Land the fix" and "[Monitor] Old watch" are shown in the sidebar with the default theme
- **THEN** both rows show a `.session-row__stage--merge` badge whose text is exactly "Merge" and whose `title` and `aria-label` are "Stage: Merge"
- **AND** no `.session-row__stage--monitor` badge exists, and neither row's title text contains "[Monitor]" or "[Merge]"
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge --grep "merge badge reads merge for new and old titles"`
