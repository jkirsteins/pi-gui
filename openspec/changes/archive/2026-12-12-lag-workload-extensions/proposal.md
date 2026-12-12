## Why

The scripted lag workload (`perf:lag-workload`) runs with a fresh temporary pi agent folder. So it loads no user extensions, and heavy extensions cannot be measured with it. Since TASK-147, pi extensions run in runtime utility processes, not in Electron main. A run with a deliberately slow extension shows whether main stays free.

## What Changes

- `perf:lag-workload` gets a repeatable `--extension <path>` flag. Each path (a file or a folder) is copied into every run's temporary agent folder, under `extensions/`, where pi finds it. The user's real agent folder is never read or written.
- Each run's `workload.json` lists the extensions the run loaded. `report.md` lists them per run.
- The repository ships a test extension, `apps/desktop/scripts/lag-probe/extensions/block-on-new-thread.ts`. On each thread start it blocks its own event loop for N ms (`PI_GUI_BLOCK_EXTENSION_MS`, default 1000). It appends one marker line per thread start to `block-on-new-thread.log` in the run folder.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lag-workload`: adds requirements: the command accepts `--extension`. Runs copy the chosen extensions into their temporary agent folder. `workload.json` and the report list them.

## Out of scope

- Probing the runtime processes in the lag probe.
- MCP servers and the Claude bridge.
- Copying the user's whole agent folder or settings.

## Impact

- `apps/desktop/scripts/lag-probe/workload-cli.ts`, `workload.ts`
- `apps/desktop/electron/diagnostics/lag-report.ts`
- New `apps/desktop/scripts/lag-probe/extensions/block-on-new-thread.ts`
- Tests: `apps/desktop/tests/unit/lag-workload.spec.ts`, `apps/desktop/tests/unit/lag-report.spec.ts`, `apps/desktop/scripts/lag-probe/workload-cli.test.mjs`
- `apps/desktop/README.md` (one sentence on the flag)
