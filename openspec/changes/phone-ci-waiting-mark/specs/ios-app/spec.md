## ADDED Requirements

### Requirement: A thread row draws the CI wait ring

A row with `CiWaiting` SHALL draw an 11 pt dashed ring in the running colour where the running spinner sits. With `CiWaitingRolledUp` the ring SHALL be muted. The ring SHALL pulse and SHALL not turn (look in design.md). The mark `thread-<id>-mark` SHALL be labelled "Waiting for CI checks" or "Waiting for CI checks in subthreads". The demo SHALL hold one row of each kind.

#### Scenario: The demo shows the CI ring and the muted ring with their labels

- **WHEN** the user taps "Try demo"
- **THEN** within 10 seconds the row "Add a search box" (`thread-demo-19`) has the mark `thread-demo-19-mark` labelled "Waiting for CI checks", and its stage badge `thread-demo-19-stage` reads "Merge"
- **AND** the row "Run epic TASK-40" (`thread-demo-20`) has the mark `thread-demo-20-mark` labelled "Waiting for CI checks in subthreads"
- **AND** both marks are 11 pt wide and 11 pt high, within 0.5 pt
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testCiWaitingRowsShowTheCiRing`
