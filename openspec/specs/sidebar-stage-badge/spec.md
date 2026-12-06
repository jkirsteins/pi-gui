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
