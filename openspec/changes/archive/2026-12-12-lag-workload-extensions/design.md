## Context

`perf:lag-workload` (`apps/desktop/scripts/lag-probe/workload-cli.ts`) parses flags and calls `runWorkload` in `workload.ts`. For each run, `runWorkload` creates a temporary user data folder and calls `runOnce`. `runOnce` runs the Playwright spec `apps/desktop/tests/perf/lag-workload.spec.ts`. The spec starts the app through `startStopWorkRig` (`apps/desktop/tests/helpers/stop-work-rig.ts`). The rig uses `<userDataDir>/agent` as the agent folder and sets `PI_CODING_AGENT_DIR` to it. After each run, `runWorkload` reads the run's `workload.json`, adds the load sample, and writes it back. `renderLagReport` (`apps/desktop/electron/diagnostics/lag-report.ts`) builds `report.md` from all runs.

## Spikes

All spikes ran in a throwaway detached worktree at `/tmp/spike-252` (commit e458ba6, the base of this task), with `pnpm install` and `pnpm run build`.

1. **An extension in the temporary agent folder loads, outside main.** A spike spec used `startStopWorkRig` and wrote `<agentDir>/extensions/spike-block.ts` in its `seed` callback. The extension appended a line on load and on each `session_start`. Result: the extension loaded in several processes with `process.type` = `utility` and `PI_GUI_PROCESS_ROLE` = `runtime`. None had the main pid (read with `electronApp.evaluate(() => process.pid)`). It saw `PI_CODING_AGENT_DIR` = the temporary agent folder.
2. **Which event to hook.** `session_start` fired once per thread, each time with `reason: "startup"`, in a fresh runtime process. This held for two new threads and for one seeded thread that was opened. So the extension hooks `session_start` with any reason. The pi docs list the reasons `startup | reload | new | resume | fork`.
3. **The block does not reach main, and the workload still passes.** A copy of `lag-workload.spec.ts` copied the extension (1000 ms busy wait per `session_start`) into the agent folder and ran with `--size smoke`. Result: the run passed in 16.8 s. The extension ran 6 times (3 seeded threads opened, 2 streaming threads, 1 lifecycle thread), each 1000 ms in a runtime process. Main had one block of 111 ms. In the first spike, main's largest block was 132 ms.
4. **Seeding does not wipe the agent folder.** `seedAgentDir` and the rig only `mkdir -p` the folder and write `settings.json`, `models.json` and `auth.json`. Files copied into `<userDataDir>/agent/extensions/` before `runOnce` survive.
5. **Environment reaches the extension.** `buildDesktopLaunchEnv` in `tests/helpers/electron-app.ts` passes the parent environment through (it drops only provider keys and the variables in `INHERITED_APP_ENV_VARS`, which do not include `PI_GUI_LAG_WORKLOAD_OUT`). `createRuntimeSpawner` in `electron/runtime/spawn-runtime.ts` passes `process.env` to each runtime process. So `PI_GUI_LAG_WORKLOAD_OUT` and `PI_GUI_BLOCK_EXTENSION_MS` reach the extension.
6. **Relative paths.** `pnpm --dir apps/desktop run <script>` runs the script in `apps/desktop`. It sets `INIT_CWD` to the folder the user ran it from (checked: `INIT_CWD` = `~/Downloads` when run from there). `pnpm exec` does not set it.

## Decisions

### D1. The runner copies extensions, not the spec

`WorkloadOptions` gets `extensions?: readonly string[]` (absolute paths). Before each `runOnce`, `runWorkload` copies each path with `cp(path, join(userDataDir, "agent", "extensions", basename(path)), { recursive: true })`. It writes nothing else and reads nothing from the user's agent folder. The spec and the rig stay unchanged. This keeps the copy testable with a fake `runOnce`. When two paths have the same base name, the later copy overwrites the earlier one. No guard is added for this.

### D2. The CLI flag

`--extension <path>` may repeat. The CLI resolves each path against `process.env.INIT_CWD ?? process.cwd()` (spike 6) and passes the list to `runWorkload`. The usage text names the flag. A missing path fails the run when `cp` throws, so it exits 1 like any other run failure. No extra check is added.

### D3. workload.json and the report

After each run, `runWorkload` writes `extensions: string[]` into the run's `workload.json`, next to `loadSample`. The list holds the base names, in flag order, and is `[]` without the flag. `WorkloadInfo` gets `extensions?: readonly string[]`. The multi-run report (the one with run rows) gets a section `## Extensions` right after the `## Runs` table. It has one line per run: `- <run name>: <names joined by ", ">`, or `- <run name>: none` when the list is empty or missing. The single-recording report has no workload and gets no section.

### D4. The test extension

The file is `apps/desktop/scripts/lag-probe/extensions/block-on-new-thread.ts`. Its default export takes the pi extension API and registers one `session_start` handler. At run time it imports only Node built-ins, so it works when copied anywhere. (A type-only import of `ExtensionAPI` from `@earendil-works/pi-coding-agent` is fine for typechecking under `tsconfig.electron.json`, which includes `scripts/lag-probe/**/*.ts`.) The handler:

- reads N from `PI_GUI_BLOCK_EXTENSION_MS`, default 1000;
- busy-waits N ms with `Date.now()`, so the event loop is blocked;
- when `PI_GUI_LAG_WORKLOAD_OUT` is set, appends one JSON line `{"pid", "reason", "blockedMs", "at"}` to `<PI_GUI_LAG_WORKLOAD_OUT>/block-on-new-thread.log`.

The marker ends in `.log`, not `.jsonl`. `loadRuns` treats the last `*.jsonl` file in a run folder as the recording. The CLI test also expects exactly one `.jsonl` file per run folder.

### D5. What "no stall as long as the block" means

The probe ticks every `LAG_PROBE_TICK_MS` (50 ms) and records a block as the tick's delay. A busy wait of N ms in main would show as a main block with a delay of at least N - 50 ms. So the check is: the recording has no `block` record with `process` = `main` and `delay >= N - LAG_PROBE_TICK_MS`. N = 1000 in the check, which is 20 times `LAG_PROBE_BLOCK_THRESHOLD_MS` (50 ms). The largest main block in the spikes was 132 ms. The marker lines also carry the pid. Every marker pid must differ from the main pid in the recording's `start` record.

### D6. Proving the real agent folder is untouched

pi uses `PI_CODING_AGENT_DIR` as the agent folder, and `~/.pi/agent` only when it is unset. The end-to-end check runs the CLI with `PI_CODING_AGENT_DIR` set to a canary folder that holds `settings.json` and `extensions/keep.ts`. After the run, the canary must hold the same files with the same contents. The check does not touch the real `~/.pi/agent`.

## Risks

- Each thread start waits N ms in its runtime process, so a run takes a few seconds longer. Spike 3 passed with N = 1000.
- The end-to-end check builds the app and runs one smoke run, about 1 minute. It uses `--force`, so a busy machine does not refuse it.
