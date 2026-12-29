## ADDED Requirements

### Requirement: The core holds picked values until the desktop confirms them

The core SHALL hold each value the user picks, per setting, on both surfaces with the same code. While it holds one, that value SHALL be shown instead of the desktop's value. A newer pick for the same setting SHALL replace it, and the answer to a replaced pick SHALL change nothing. A failed pick SHALL be dropped, so the desktop's value is shown again.

#### Scenario: A picked value shows until its answer, and the newest pick wins

- **WHEN** a suite test on each surface starts from the thinking level "low", plans a hold for picks, and picks "medium" and then "high"
- **THEN** "high" is shown while both are held
- **WHEN** the pick of "medium" fails
- **THEN** "high" is still shown
- **WHEN** the pick of "high" fails
- **THEN** "low" is shown
- **Verified by:** `node scripts/check-cargo-test.mjs pi-remote-core client_core suite_newest_pick_shows_until_its_answer && node scripts/check-cargo-test.mjs pi-client-wasm client_core suite_newest_pick_shows_until_its_answer`
