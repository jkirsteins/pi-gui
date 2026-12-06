## ADDED Requirements

### Requirement: A closed task is shown as a red Done pill

The sidebar SHALL read a "[Closed] <title>" title like the other stage tags and draw a stage badge reading "Done", shaped like the other badges and labelled "Stage: Done, closed without merging". Its border SHALL be the theme's error color and its text that color mixed 40% with 60% of the theme's strongest text color.

#### Scenario: The Closed tag is split off the title

- **WHEN** the stage title parser is given "[Closed] Drop it" and "[Closed] TASK-9: Drop it"
- **THEN** it returns the stage "Closed" and the title "Drop it" for both, and the backlog task "TASK-9" for the second
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/stage-title.spec.ts --grep "closed tag is split off the title"`

#### Scenario: Closed badge reads Done with the same pill shape

- **WHEN** threads titled "[Design] Default to worktree" and "[Closed] Drop the pill" are shown in the sidebar with the default theme
- **THEN** the `.session-row__stage--closed` badge's text is exactly "Done", its `title` and `aria-label` are "Stage: Done, closed without merging", it contains no `svg` element, and its computed height, padding, border radius, border width, font size, font weight and line height equal those of the Design badge
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge --grep "closed badge reads done with the same pill shape"`

#### Scenario: Closed badge is red in every theme

- **WHEN** the thread titled "[Closed] Drop the pill" is shown unselected in the sidebar, for each theme preset in both Light and Dark appearance
- **THEN** the closed badge's computed border color equals that preset's `--error` token (each RGB channel within 2), its text color equals that preset's `--error` mixed 40% with 60% of its `--text-strong` token (each RGB channel within 2), and its background is fully transparent
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge --grep "closed badge is red in every theme"`

### Requirement: Closed badge text is legible in every theme

The closed badge's text SHALL have a contrast of at least 4.5:1 against the background directly behind it in every theme preset, light and dark, selected or not.

#### Scenario: Closed badge text is legible

- **WHEN** the thread titled "[Closed] Drop the pill" is shown in the sidebar for each theme preset, in Light and in Dark appearance, both as the selected row and as an unselected row
- **THEN** the contrast ratio between the closed badge's computed text color and the opaque background behind it is at least 4.5:1 in every case
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge --grep "closed badge text is legible"`
