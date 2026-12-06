# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
