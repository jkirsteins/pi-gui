# sidebar-stage-badge Specification

## Purpose

Defines how a lead thread's lifecycle stage is shown as a badge in front of its title in the sidebar, and that the badge stays legible in every theme.

## Requirements

### Requirement: Stage badge text is legible in every theme

The sidebar SHALL draw a lead thread's stage badge (any stage other than Done, which shows a check icon) with text whose contrast against the background directly behind the badge is at least 4.5:1, in every theme preset, in both light and dark mode, whether or not the thread's row is selected. Transparency mode is out of scope.

#### Scenario: Badge text contrast in light mode

- **WHEN** a thread titled "[Design] Default to worktree" is shown in the sidebar with the Light appearance, for each theme preset, both as the selected row and as an unselected row
- **THEN** the contrast ratio between the badge's computed text color and the opaque background behind the badge is at least 4.5:1
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge --grep "stage badge text is legible in light mode"`

#### Scenario: Badge text contrast in dark mode

- **WHEN** a thread titled "[Design] Default to worktree" is shown in the sidebar with the Dark appearance, for each theme preset, both as the selected row and as an unselected row
- **THEN** the contrast ratio between the badge's computed text color and the opaque background behind the badge is at least 4.5:1
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge --grep "stage badge text is legible in dark mode"`

### Requirement: Stage badge styling uses only defined theme variables

Every CSS custom property referenced by the stage badge rules in the sidebar stylesheet SHALL be one the app defines: a theme token produced by the theme engine, or a variable declared in the app's stylesheets.

#### Scenario: An undefined variable in the badge rules is caught

- **WHEN** the unit test reads every `var(--name)` used inside `.session-row__stage` rules in `apps/desktop/src/styles/sidebar.css`
- **THEN** each name is either a key returned by the theme engine for every preset and variant, or a custom property declared in a stylesheet under `apps/desktop/src/styles/`, and the test fails naming any variable that is neither
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/sidebar-stage-badge.spec.ts`
