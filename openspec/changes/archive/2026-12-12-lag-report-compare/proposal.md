## Why

The lag probe (TASK-246) has a report command (`lag-report`) and a scripted workload (`perf:lag-workload`). The workload writes one output folder per label. Its purpose is to compare builds, for example before and after a performance fix. Today that means reading two markdown reports side by side and doing the sums by hand. Source: TASK-248, part of the epic TASK-281.

## What Changes

- New command `pnpm --dir apps/desktop run lag-compare -- <before> <after> [--out <file>]`. Each input is a workload output folder, a run folder or a recording file. It writes markdown to the file or to standard output.
- The comparison shows, per section tag and per process (main, renderer), the change in count, total, p95 and max. A tag on only one side is marked `new` or `gone`.
- It shows the change in untagged time per process on its own line, the change in total blocked time per process, and the change in slow interactions (total count, and per interaction the count and median duration).
- A side with several runs uses the median of its runs, like the multi-run report.
- When either side ran on a busy machine, the header says which side and that the comparison is unreliable.
- The existing report's output does not change. Some of its helpers are exported for reuse.

## Capabilities

### New Capabilities

### Modified Capabilities

- `lag-probe`: adds a compare command next to the report command. The `lag-probe` capability owns `lag-report` and the analysis it reuses.

## Impact

- `apps/desktop/electron/diagnostics/lag-report.ts`: export the analysis and formatting helpers. No behaviour change.
- New `apps/desktop/electron/diagnostics/lag-compare.ts`: the pure comparison renderer.
- New `apps/desktop/scripts/lag-probe/compare-cli.ts` and the package script `lag-compare` in `apps/desktop/package.json`.
- New unit test `apps/desktop/tests/unit/lag-compare.spec.ts` and fixtures under `apps/desktop/tests/fixtures/lag-compare/`.
- `apps/desktop/README.md`: a short note on the command.
