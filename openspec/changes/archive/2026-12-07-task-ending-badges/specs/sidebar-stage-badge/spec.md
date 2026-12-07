## REMOVED Requirements

### Requirement: A closed task is shown as a red Done pill

**Reason**: The red badge read "Done", so a dropped task looked finished in the same words as a successful one. With three endings the badge text must name the ending.

**Migration**: Replaced by "A closed task is shown as a red Closed pill". Test "closed badge reads done with the same pill shape" is renamed "closed badge reads closed with the same pill shape" and now expects the text "Closed" and the label "Stage: Closed". Tests "closed tag is split off the title" and "closed badge is red in every theme" are kept as they are.

## ADDED Requirements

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
