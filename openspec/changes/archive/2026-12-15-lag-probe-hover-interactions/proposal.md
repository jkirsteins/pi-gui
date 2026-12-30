## Why

The user reports that typing in the composer and hover effects lag badly when several threads are open. Epic TASK-281 fixes only causes that a measurement shows. The lag probe records slow key presses and clicks, but not slow hovers, so hover lag cannot be measured today. The report also mixes key presses with clicks, so it does not give the analysis the numbers it needs: how many key presses and hovers were slow, and how slow they were.

This change comes from backlog task TASK-281.39.

## What Changes

- The renderer probe records a slow hover as an `interaction` record named `pointerover`. It uses the same Event Timing observer and the same 100 ms threshold as key presses.
- The report gets a section "Typing and hover". It has one row per run with the count and median duration of slow key presses (`keydown`) and of slow hovers (`pointerover`).
- The existing report tables stay as they are. The "Slow interactions" table also lists `pointerover` rows, because it groups every interaction record.
- Machine load needs no change. The probe already writes a `load` record every 5 seconds (1-minute load average, machine CPU, pi-gui CPU, other programs CPU, busy flag), and the report already has a "Machine load" section.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lag-probe`: the renderer records slow hovers, and the report counts slow key presses and slow hovers per run.

## Impact

- `apps/desktop/electron/diagnostics/lag-probe-renderer-core.ts`: add `pointerover` to the recorded events.
- `apps/desktop/electron/diagnostics/lag-report.ts`: add the "Typing and hover" section to the single-run and multi-run reports.
- `apps/desktop/tests/fixtures/lag-probe/session.expected.md`: gets the new section.
- Tests: `apps/desktop/tests/core/lag-probe.spec.ts` and `apps/desktop/tests/unit/lag-report.spec.ts`.
- No new dependency. No change to the recording format version.
