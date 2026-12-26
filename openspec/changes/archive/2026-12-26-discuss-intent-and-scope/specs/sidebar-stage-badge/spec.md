## ADDED Requirements

### Requirement: Discuss badge text is legible in every theme

The Discuss badge's text SHALL have a contrast of at least 4.5:1 against the background directly behind it in every theme preset, light and dark, selected or not.

#### Scenario: Discuss badge text is legible

- **WHEN** the thread titled "[Discuss] Shape the intake" is shown in the sidebar for each theme preset, in Light and in Dark appearance, both as the selected row and as an unselected row
- **THEN** the contrast ratio between the Discuss badge's computed text color and the opaque background behind it is at least 4.5:1 in every case
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge --grep "discuss badge text is legible"`
