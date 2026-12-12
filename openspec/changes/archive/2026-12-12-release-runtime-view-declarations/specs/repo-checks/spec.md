## ADDED Requirements

### Requirement: Generated release output is ignored only where it is created

The repository SHALL ignore the generated release launch folders under `apps/desktop/` whose names start with `release-`. The repository SHALL NOT ignore other folders whose names start with `release-`, such as an OpenSpec change folder.

#### Scenario: An OpenSpec change named release-* is tracked and desktop release output is ignored

- **GIVEN** the repository's `.gitignore`
- **WHEN** git checks `openspec/changes/release-runtime-view-declarations/proposal.md`, `apps/desktop/release-candidate/x` and `apps/desktop/release-notification-onboarding/x`
- **THEN** the change file is not ignored, and both desktop release paths are ignored
- **Verified by:** `! git check-ignore -q --no-index openspec/changes/release-runtime-view-declarations/proposal.md && git check-ignore -q --no-index apps/desktop/release-candidate/x && git check-ignore -q --no-index apps/desktop/release-notification-onboarding/x`
