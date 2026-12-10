## Why

`perf:lag-workload` writes its results by default into `apps/desktop/test-results/lag-workload/`. That folder is inside Playwright's output folder for `apps/desktop/playwright.config.ts`, and Playwright deletes its output folder at the start of every run. The workload starts one Playwright run per workload run, so run 2 deletes run 1's results and the report misses runs. Every unit or e2e run also deletes saved workload results.

## What Changes

- The default results folder becomes `apps/desktop/lag-results/<timestamp>-<label>/`. It is outside every Playwright output folder in the repository.
- The root `.gitignore` ignores `/apps/desktop/lag-results/`, so git and Prettier skip it.
- Each workload run keeps its Playwright output in `run-<n>/playwright/`, so the workload no longer clears `apps/desktop/test-results`.
- `--out` and the "folder not empty" refusal stay as they are.
- `apps/desktop/README.md` names the new default folder.
- The CLI smoke test runs without `--out`, so the default folder is tested with real Playwright runs.
- A new test asks Playwright for the output folder of every Playwright config in the repository and checks that the default results folder is outside all of them.

Out of scope: the Playwright configs' output folders, what the workload measures, and the report format.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lag-workload`: the default results folder moves. New requirements keep it outside every Playwright output folder, and keep it ignored by git and Prettier and named in the README.

## Impact

- `apps/desktop/scripts/lag-probe/workload.ts` (default folder).
- `apps/desktop/scripts/lag-probe/workload-cli.test.mjs` (changed smoke test, new output folder test).
- `.gitignore`, `apps/desktop/README.md`.
- `.pi/task/review-log.md`: this change's review record (the reviewer's findings for PR #75). It is not product code.
