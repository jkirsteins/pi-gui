## ADDED Requirements

### Requirement: A phone benchmark measures the view while a 50-entry thread streams

`node apps/ios/scripts/ios.mjs view-cost` SHALL run the phone benchmark. It SHALL stream 200 frames into a 50-entry thread, each followed by a frame that changes nothing. It SHALL print the core's view build time per frame, the encoded view size, the Swift decode time per view, the number of render requests the core makes and the number of those that change the encoded view.

#### Scenario: The phone benchmark streams the fixture and prints its numbers

- **WHEN** the command runs the cargo test `view_cost` of `pi-remote-core` in release mode with `VIEW_COST_OUT` set, generates the Swift types into `target/ios/view-cost`, and runs the Swift package `apps/ios/tools/view-cost` in release mode on the written view
- **THEN** the cargo test asserts that the open thread's view has 50 items, that the streaming reply's text grew in all 200 frames, and that each unchanged frame leaves the encoded view equal to the one before it
- **AND** the command prints the lines `view bytes: <n>`, `core view build: <ms> ms`, `swift decode: <ms> ms`, `render requests: <n>` and `changed views: <n>`, with `changed views: 200`
- **Verified by:** `node apps/ios/scripts/ios.mjs view-cost`

### Requirement: A desktop benchmark measures the transcript patch path while a 50-entry thread streams

A desktop unit test SHALL stream 200 frames into a 50-row transcript record through `selectedTranscriptPatch` and `applySelectedTranscriptPatch`, with a JSON round trip between them as over IPC. It SHALL print the patch build time, the apply time and the patch size per frame, and the size of the whole record.

#### Scenario: The desktop benchmark streams the fixture through patches

- **WHEN** the test builds a 50-row record whose last row is an assistant message, and 200 times replaces the last row with a row whose text is longer
- **THEN** every patch has `start` 49, `deleteCount` 1 and one row
- **AND** after the last frame the renderer's record deep-equals the main process's record
- **AND** the test prints `patch build: <ms> ms`, `patch apply: <ms> ms`, `patch bytes: <n>` and `record bytes: <n>`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/transcript-stream-cost.spec.ts`

### Requirement: The streaming cost numbers are recorded

`docs/streaming-cost.md` SHALL record the phone numbers before and after this change and the desktop numbers, with the date and machine of the measurement.

#### Scenario: The document records the numbers

- **WHEN** the check reads `docs/streaming-cost.md`
- **THEN** it finds the section `## Phone` with the rows `View bytes`, `Core view build (ms)`, `Swift decode (ms)` and `Renders reaching the shell`, each with a non-negative number in the columns `Before` and `After`
- **AND** `View bytes` and `Renders reaching the shell` are smaller after than before
- **AND** it finds the section `## Desktop` with the rows `Patch build (ms)`, `Patch apply (ms)`, `Patch bytes` and `Record bytes`, each with a non-negative number in the column `Value`
- **AND** a line starting `Measured on` that names a date in the form YYYY-MM-DD
- **AND** the check exits non-zero when a section, a row, a number or the date is missing, or when an after number is not smaller
- **Verified by:** `node --test scripts/streaming-cost.test.mjs`
