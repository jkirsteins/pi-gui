## ADDED Requirements

### Requirement: Rows draw the CI ring and the moon, and pills name their quiet mark

A CI row SHALL draw an 11 pt pulsing dashed ring in the running colour where the spinner sits, muted when rolled up. A sleeping row SHALL draw a muted moon there, fainter when rolled up. The mark SHALL be labelled by `QuietMarkText.label`, which gives the wake time as the local short time, with the date when it is not today. A pill SHALL draw the same mark, and its accessibility value SHALL name it. The demo SHALL hold the rows and pills in design.md.

#### Scenario: Quiet mark labels say when the thread wakes

- **WHEN** `QuietMarkText.label` gets the locale "en_GB", the time zone "UTC" and now "2026-12-24T09:00:00Z", for: `Sleeping` waking "2026-12-24T14:30:00.000Z"; `Sleeping` waking "2026-12-26T14:30:00.000Z"; `CiWaiting` waking "2026-12-24T14:30:00.000Z"; `CiWaiting` with no wake time; `CiWaitingRolledUp`; `SleepingRolledUp` waking "2026-12-24T14:30:00.000Z"; `Running`
- **THEN** the labels are, in order: "Sleeping - wakes 14:30"; "Sleeping - wakes 26 Dec at 14:30"; "Waiting for CI checks - next check 14:30"; "Waiting for CI checks"; "Waiting for CI checks in subthreads"; "Sleeping in subthreads - wakes 14:30"; nil
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/QuietMarkTextTests/testLabelsSayWhenTheThreadWakes`

#### Scenario: The demo shows the CI ring and the moon on rows and pills

- **WHEN** the user taps "Try demo"
- **THEN** within 10 seconds `thread-demo-19-mark` is labelled "Waiting for CI checks" and `thread-demo-19-stage` reads "Merge"
- **AND** `thread-demo-20-mark` is labelled "Waiting for CI checks in subthreads"
- **AND** `thread-demo-21-mark` has a label that starts with "Sleeping in subthreads - wakes "
- **AND** `thread-demo-22-mark` has a label that starts with "Sleeping - wakes "
- **AND** each of those four marks is 11 pt wide and 11 pt high, within 0.5 pt
- **WHEN** the user opens "Add a search box" (`demo-19`)
- **THEN** within 10 seconds `pill-demo-19` has the value "ci-waiting" and `pill-demo-23` (labelled "PR Babysitter") has the value "ci-waiting"
- **WHEN** the user goes back and opens "Ship the onboarding flow" (`demo-21`)
- **THEN** within 10 seconds `pill-demo-24` (labelled "PR Babysitter") has the value "sleeping" and `pill-demo-21` has the value "none"
- **Verified by:** `node apps/ios/scripts/ios.mjs test --only PiUITests/DemoTests/testQuietMarksShowOnRowsAndPills`
