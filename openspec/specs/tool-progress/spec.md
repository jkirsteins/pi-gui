# tool-progress Specification

## Purpose

TBD - created by archiving change gate-progress-and-cancel. Update Purpose after archive.

## Requirements

### Requirement: A running tool card shows the tool's latest progress line

The driver SHALL forward a `tool_execution_update` whose `partialResult` is an object with text parts in `content` as a `toolUpdated` event whose text is those parts joined with newlines. While the tool runs, its tool card SHALL show the last non-empty line of the latest update text, and each new update SHALL replace it. Once the tool succeeds, the card SHALL NOT show the progress line.

#### Scenario: A running bash card shows its latest output line

- **WHEN** the model calls bash with a command that prints `step one`, waits for a file, prints `step two`, and waits for a second file
- **THEN** while the command waits for the first file, the bash card shows `step one`
- **AND** after the first file is created, the card shows `step two` and no longer shows `step one`
- **AND** after the second file is created and the tool succeeds, the card header shows neither line
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/tool-progress.spec.ts -g "a running bash card shows its latest output line"`
