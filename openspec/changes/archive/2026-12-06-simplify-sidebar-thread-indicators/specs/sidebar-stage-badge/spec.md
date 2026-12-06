## ADDED Requirements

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
