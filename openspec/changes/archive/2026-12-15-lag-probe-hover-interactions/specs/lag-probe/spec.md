## ADDED Requirements

### Requirement: Slow hovers are recorded

The renderer SHALL write an `interaction` record named `pointerover` for every `pointerover` event of 100 ms or more, with the same fields as a slow key press (the safe target, duration, input delay, processing time). It SHALL record no other hover event (`pointerenter`, `pointerleave`, `pointerout`, `mouseover`, `mouseout`, `mouseenter`, `mouseleave`), so one hover gives one record.

#### Scenario: A slow hover is recorded once

- **WHEN** the probe is on, the test adds an element with test id `lag-hover-target` whose `pointerover` listener busy-waits 300 ms, and the mouse moves from outside that element onto it
- **THEN** the recording gets exactly one `interaction` record named `pointerover` with target `lag-hover-target`, a processing time of at least 300 ms and a duration of at least 250 ms
- **AND** the recording has no `interaction` record named `pointerenter`, `pointerleave`, `pointerout`, `mouseover`, `mouseout`, `mouseenter` or `mouseleave`
- **Verified by:** `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/lag-probe.spec.ts -g "a slow hover is recorded once"`

### Requirement: The report counts slow key presses and slow hovers per run

The report SHALL have a section `## Typing and hover`, after the slow interactions section, in the single-run report and in the multi-run report. It SHALL have a table with the columns `Run`, `Slow key presses`, `Key median ms`, `Slow hovers` and `Hover median ms`, and one row per run in input order. A slow key press is an `interaction` record named `keydown`. A slow hover is an `interaction` record named `pointerover`. The median column SHALL show `-` when its count is 0.

#### Scenario: The report counts slow key presses and slow hovers per run

- **WHEN** the report is made from three runs: `run-a` with `keydown` durations 120, 200 and 400 ms, `pointerover` durations 150 and 300 ms, and one `keyup` and one `mouseover` record, `run-b` with one `keydown` of 110 ms and no `pointerover`, and `run-c` with one `pointerover` of 130 ms and no `keydown`
- **THEN** the report has a `## Typing and hover` section with the rows `| run-a | 3 | 200 | 2 | 225 |`, `| run-b | 1 | 110 | 0 | - |` and `| run-c | 0 | - | 1 | 130 |`
- **AND** the report made from `run-a` alone has the same section with the row for `run-a`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-report.spec.ts -g "the report counts slow key presses and slow hovers per run"`
