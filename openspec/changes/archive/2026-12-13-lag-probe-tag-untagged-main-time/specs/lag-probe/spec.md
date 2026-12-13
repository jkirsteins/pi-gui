## ADDED Requirements

### Requirement: Runtime messages are timed by kind

When the probe is on, main SHALL time each message it receives from a runtime process as a section `runtime.receive:<kind>`, where kind is the message's `kind` (`ready`, `response`, `call`, `cancel`, `event` or `pong`). Main SHALL also time the delivery of each runtime session event to its listeners as a section `runtime.receive:event:<type>`, where type is the event's `type`.

#### Scenario: Runtime messages are timed by kind

- **WHEN** the probe is on, the user starts a thread with the prompt "Say hello", the scripted answer appears, and the app quits
- **THEN** the main summaries have the sections `runtime.receive:ready`, `runtime.receive:response`, `runtime.receive:call` and `runtime.receive:event`, each with at least one call
- **AND** the main summaries have at least one section whose name starts with `runtime.receive:event:` and has at least one call
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts -g "runtime messages are timed by kind"`

### Requirement: Garbage collection pauses in main are recorded

When the probe is on, main SHALL record each garbage collection pause as a span `gc:<kind>` (`minor`, `major`, `incremental`, `weakcb` or `other`). Each main summary after the first pause SHALL have a `gc` field: pause count, total and longest pause in its interval (ms), zeroes when it had none. A pause SHALL count in full, also inside a section. At quit, main SHALL take the pauses the observer holds; a pause Node has not passed to it yet is not counted.

#### Scenario: Garbage collection pauses in main are recorded

- **WHEN** the probe is on, the test makes main allocate and drop 2 000 000 small objects through the test runner, and the app quits
- **THEN** the `gc` counts of the main summaries add up to more than 0, and their totals add up to more than 0 ms
- **AND** the main summaries have at least one section whose name starts with `gc:`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts -g "garbage collection pauses in main are recorded"`

### Requirement: The report shows garbage collection in main

The lag report SHALL show a garbage collection line in its main process section when a main summary has a `gc` field: the pause count, the total and the longest pause. One recording SHALL get sums over its main summaries. Several runs SHALL get the median of each run's values. A report whose recordings have no `gc` field SHALL have no such line.

#### Scenario: The report shows garbage collection in main

- **WHEN** a report is made from one recording whose main summaries have `gc` values `{ count: 3, total: 12, max: 6 }` and `{ count: 2, total: 8, max: 9 }`
- **AND** a report is made from three runs whose main summaries add up to counts 5, 7 and 9, totals 20, 30 and 40 ms and longest pauses 9, 4 and 6 ms
- **THEN** the first report contains the line `Garbage collection in main: 5 pauses, 20 ms in total, longest 9 ms`
- **AND** the second report contains the line `Garbage collection in main (median of runs): 7 pauses, 30 ms in total, longest 6 ms`
- **AND** the report of the existing fixture `session.jsonl` has no line that starts with `Garbage collection in main`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-report.spec.ts -g "the report shows garbage collection in main"`
