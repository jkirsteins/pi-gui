## Why

Only gates write to the check ledger. `recordRun` (`plugins/lifecycle/src/ledger.ts`) is called only from `runChecks` (`src/gates.ts`). So a gate runs again every scenario check that the implementer passed on the same commit a minute earlier. In TASK-360.9 this cost 86 s and 80 s of pure repeats. Whole-repo suites are not tracked at all, so workers run them again and again. Worker runs also have no time limit: in TASK-360.31 one run hung for 60 minutes.

Backlog task: TASK-431.1 (subtask of TASK-431).

## What Changes

- A new lifecycle tool `run_check` runs one check for a worker. It accepts only one of the task's scenario check commands, exactly as the gates read them, or a suite command named in the project's `openspec/lifecycle.json`. It refuses any other command and runs nothing.
- `run_check` uses the gate's ledger. On clean, committed code it returns a recorded pass without running, or it runs the command and records the result. On uncommitted code it runs the command and records nothing.
- `run_check` has the gate's time limit (`CHECK_TIMEOUT_MS`, 30 minutes). A run that hits it fails, and the reply names the limit.
- The newest recorded run on the same code (ignoring `openspec/`) decides whether a check may be skipped. So a failing run stops an older pass from letting anything skip. This applies to gates and to `run_check`.
- `openspec/lifecycle.json` gets an optional `suites` list of commands. pi-gui names its own suites there. The plugin names none.
- The implementer and babysitter prompts get one line each: run scenario checks and named suites with `run_check`.

## Capabilities

### New Capabilities

- `worker-check-runs`: workers run scenario checks and named suites through `run_check`, which shares the gate ledger and the gate time limit.

### Modified Capabilities

None. The gates keep their behaviour; they only read worker runs from the same ledger.

## Impact

- `plugins/lifecycle/src/ledger.ts`: `passedOnSameCode` follows the newest run on the same code.
- `plugins/lifecycle/src/gates.ts`: one shared function runs a check through the ledger for both gates and `run_check`.
- `plugins/lifecycle/src/state.ts`: read `suites` from `openspec/lifecycle.json`.
- `plugins/lifecycle/extensions/lifecycle.ts`: register `run_check`.
- `plugins/lifecycle/prompts/implementer.md`, `babysitter.md`: one line each.
- `openspec/lifecycle.json`: pi-gui's suites.
