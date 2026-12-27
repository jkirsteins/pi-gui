# sidebar-stage-badge Specification

## Purpose

Defines how a lead thread's lifecycle stage is shown as a badge in front of its title in the sidebar, and that the badge stays legible in every theme.

## Requirements

### Requirement: Stage badge text is legible in every theme

The sidebar SHALL draw every lead thread's stage badge, including the Done badge, with text whose contrast against the background directly behind the badge is at least 4.5:1, in every theme preset, in both light and dark mode, whether or not the thread's row is selected. Transparency mode is out of scope.

#### Scenario: Badge text contrast in light mode

- **WHEN** threads titled "[Design] Default to worktree" and "[Done] Ship the pill" are shown in the sidebar with the Light appearance, for each theme preset, both as the selected row and as an unselected row
- **THEN** for both the Design badge and the Done badge, the contrast ratio between the badge's computed text color and the opaque background behind the badge is at least 4.5:1
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge --grep "stage badge text is legible in light mode"`

#### Scenario: Badge text contrast in dark mode

- **WHEN** threads titled "[Design] Default to worktree" and "[Done] Ship the pill" are shown in the sidebar with the Dark appearance, for each theme preset, both as the selected row and as an unselected row
- **THEN** for both the Design badge and the Done badge, the contrast ratio between the badge's computed text color and the opaque background behind the badge is at least 4.5:1
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge --grep "stage badge text is legible in dark mode"`

### Requirement: Stage badge styling uses only defined theme variables

Every CSS custom property referenced by the stage badge rules in the sidebar stylesheet SHALL be one the app defines: a theme token produced by the theme engine, or a variable declared in the app's stylesheets.

#### Scenario: An undefined variable in the badge rules is caught

- **WHEN** the unit test reads every `var(--name)` used inside `.session-row__stage` rules in `apps/desktop/src/styles/sidebar.css`
- **THEN** each name is either a key returned by the theme engine for every preset and variant, or a custom property declared in a stylesheet under `apps/desktop/src/styles/`, and the test fails naming any variable that is neither
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/sidebar-stage-badge.spec.ts`

### Requirement: Done stage is shown as a green Done pill

The sidebar SHALL draw the Done stage badge as a text pill reading "Done" with the same shape and size as the other stage badges. Its border SHALL be the theme's success color and its text SHALL be the theme's success color mixed 40% with 60% of the theme's strongest text color. Other stage badges SHALL keep their neutral border and text colors.

#### Scenario: Done badge has the same pill shape as other stages

- **WHEN** threads titled "[Design] Default to worktree" and "[Done] Ship the pill" are shown in the sidebar with the default theme
- **THEN** the Done badge's text is exactly "Done", it contains no icon (no `svg` element), and its computed height, padding, border radius, border width, font size, font weight and line height equal those of the Design badge
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge --grep "done badge has the same pill shape as other stages"`

#### Scenario: Done badge is green in every theme

- **WHEN** the thread titled "[Done] Ship the pill" is shown unselected in the sidebar, for each theme preset in both Light and Dark appearance
- **THEN** the Done badge's computed border color equals that preset's `--success` token (each RGB channel within 2), its text color equals that preset's `--success` mixed 40% with 60% of its `--text-strong` token (each RGB channel within 2), and its background is fully transparent
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge --grep "done badge is green in every theme"`

#### Scenario: Other stage badges keep their neutral colors

- **WHEN** threads titled "[Design] Default to worktree" and "[Done] Ship the pill" are shown unselected in the sidebar, for each theme preset in both Light and Dark appearance
- **THEN** the Design badge's computed border color equals that preset's `--line-strong` token and its text color equals that preset's `--muted-strong` token (each RGB channel within 2)
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge --grep "other stage badges keep their neutral colors"`

### Requirement: Ready is shown as a neutral stage badge

The sidebar SHALL read a "[Ready] <title>" thread title like the other stage tags: the row shows the title without the tag and a stage badge with the text "Ready", in the same neutral colors as the other non-Done stages. The green color stays reserved for Done.

#### Scenario: The Ready tag is split off the title

- **WHEN** the stage title parser is given "[Ready] Ship it"
- **THEN** it returns the stage "Ready" and the title "Ship it"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/stage-title.spec.ts --grep "ready tag is split off the title"`

#### Scenario: Ready badge keeps neutral colors

- **WHEN** the sidebar shows a "[Ready]" thread in every theme preset in light and dark mode
- **THEN** its `.session-row__stage--ready` badge reads "Ready" and has the same border and text colors as the other non-Done stage badges
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge --grep "ready badge keeps neutral colors"`

### Requirement: Closed badge text is legible in every theme

The closed badge's text SHALL have a contrast of at least 4.5:1 against the background directly behind it in every theme preset, light and dark, selected or not.

#### Scenario: Closed badge text is legible

- **WHEN** the thread titled "[Closed] Drop the pill" is shown in the sidebar for each theme preset, in Light and in Dark appearance, both as the selected row and as an unselected row
- **THEN** the contrast ratio between the closed badge's computed text color and the opaque background behind it is at least 4.5:1 in every case
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge --grep "closed badge text is legible"`

### Requirement: A closed task is shown as a red Closed pill

The sidebar SHALL read a "[Closed] <title>" title like the other stage tags and draw a stage badge reading "Closed", shaped like the other badges and labelled "Stage: Closed". Its border SHALL be the theme's error color and its text that color mixed 40% with 60% of the theme's strongest text color.

#### Scenario: The Closed tag is split off the title

- **WHEN** the stage title parser is given "[Closed] Drop it" and "[Closed] TASK-9: Drop it"
- **THEN** it returns the stage "Closed" and the title "Drop it" for both, and the backlog task "TASK-9" for the second
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/stage-title.spec.ts --grep "closed tag is split off the title"`

#### Scenario: Closed badge reads Closed with the same pill shape

- **WHEN** threads titled "[Design] Default to worktree" and "[Closed] Drop the pill" are shown in the sidebar with the default theme
- **THEN** the `.session-row__stage--closed` badge's text is exactly "Closed", its `title` and `aria-label` are "Stage: Closed", it contains no `svg` element, and its computed height, padding, border radius, border width, font size, font weight and line height equal those of the Design badge
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge --grep "closed badge reads closed with the same pill shape"`

#### Scenario: Closed badge is red in every theme

- **WHEN** the thread titled "[Closed] Drop the pill" is shown unselected in the sidebar, for each theme preset in both Light and Dark appearance
- **THEN** the closed badge's computed border color equals that preset's `--error` token (each RGB channel within 2), its text color equals that preset's `--error` mixed 40% with 60% of its `--text-strong` token (each RGB channel within 2), and its background is fully transparent
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge --grep "closed badge is red in every theme"`

### Requirement: Every theme has a purple merged color

The theme engine SHALL produce a `--merged` token for every theme preset in light and dark mode. It SHALL be purple (hue between 250 and 290 degrees) and have a contrast of at least 3:1 against the preset's `--main` color.

#### Scenario: Merged token is purple and readable in every preset

- **WHEN** the theme tokens are derived for each theme preset in light and in dark mode
- **THEN** each has a `--merged` value that is a `#rrggbb` color, whose HSL hue is between 250 and 290 degrees, and whose contrast ratio against that preset's `--main` is at least 3
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/theme.spec.ts --grep "every preset has a purple merged color"`

### Requirement: A merged task is shown as a purple Merged pill

The sidebar SHALL read a "[Merged] <title>" title like the other stage tags and draw a stage badge reading "Merged", shaped like the other badges and labelled "Stage: Merged". Its border SHALL be the theme's `--merged` color and its text that color mixed 40% with 60% of the theme's strongest text color.

#### Scenario: The Merged tag is split off the title

- **WHEN** the stage title parser is given "[Merged] Land it" and "[Merged] TASK-9: Land it"
- **THEN** it returns the stage "Merged" and the title "Land it" for both, and the backlog task "TASK-9" for the second
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/stage-title.spec.ts --grep "merged tag is split off the title"`

#### Scenario: Merged badge reads Merged with the same pill shape

- **WHEN** threads titled "[Design] Default to worktree" and "[Merged] Land the pill" are shown in the sidebar with the default theme
- **THEN** the `.session-row__stage--merged` badge's text is exactly "Merged", its `title` and `aria-label` are "Stage: Merged", it contains no `svg` element, and its computed height, padding, border radius, border width, font size, font weight and line height equal those of the Design badge
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge --grep "merged badge reads merged with the same pill shape"`

#### Scenario: Merged badge is purple in every theme

- **WHEN** the thread titled "[Merged] Land the pill" is shown unselected in the sidebar, for each theme preset in both Light and Dark appearance
- **THEN** the merged badge's computed border color equals that preset's `--merged` token (each RGB channel within 2), its text color equals that preset's `--merged` mixed 40% with 60% of its `--text-strong` token (each RGB channel within 2), and its background is fully transparent
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge --grep "merged badge is purple in every theme"`

### Requirement: Merged badge text is legible in every theme

The merged badge's text SHALL have a contrast of at least 4.5:1 against the background directly behind it in every theme preset, light and dark, selected or not.

#### Scenario: Merged badge text is legible

- **WHEN** the thread titled "[Merged] Land the pill" is shown in the sidebar for each theme preset, in Light and in Dark appearance, both as the selected row and as an unselected row
- **THEN** the contrast ratio between the merged badge's computed text color and the opaque background behind it is at least 4.5:1 in every case
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge --grep "merged badge text is legible"`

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

### Requirement: The CI tag is shown as the Merge stage

The sidebar SHALL read a "[CI] <title>" thread title as the Merge stage with the CI flag set: the stage is "Merge", the badge reads "Merge", and the tag is not shown in the title. Other titles SHALL NOT have the CI flag.

#### Scenario: The CI tag is split off as Merge

- **WHEN** the stage title parser is given "[CI] Ship it", "[CI] TASK-9: Ship it", "[Merge] Ship it" and "[CIX] Ship it"
- **THEN** it returns `{ stage: "Merge", ciPending: true, title: "Ship it" }` for the first, the same plus the backlog task "TASK-9" for the second, `{ stage: "Merge", title: "Ship it" }` with no `ciPending` for the third, and `{ title: "[CIX] Ship it" }` for the fourth
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/stage-title.spec.ts --grep "ci tag is split off as merge"`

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

### Requirement: Discuss badge text is legible in every theme

The Discuss badge's text SHALL have a contrast of at least 4.5:1 against the background directly behind it in every theme preset, light and dark, selected or not.

#### Scenario: Discuss badge text is legible

- **WHEN** the thread titled "[Discuss] Shape the intake" is shown in the sidebar for each theme preset, in Light and in Dark appearance, both as the selected row and as an unselected row
- **THEN** the contrast ratio between the Discuss badge's computed text color and the opaque background behind it is at least 4.5:1 in every case
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge --grep "discuss badge text is legible"`
