## ADDED Requirements

### Requirement: The optimistic pin patch is stable across snapshots

The pin patch SHALL pick its provisional `pinnedAt` once, when the patch is created. Applying the same patch to any snapshot SHALL give the same provisional `pinnedAt`.

#### Scenario: Same pin patch on two snapshots taken at different times

- **GIVEN** a thread with no `pinnedAt`
- **WHEN** one pin patch is applied to a snapshot, the clock moves forward, and the same patch is applied to a second snapshot
- **THEN** both results have the same `pinnedAt`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/state-patches.spec.ts -g "pin patch keeps the same pinnedAt across snapshots"`
