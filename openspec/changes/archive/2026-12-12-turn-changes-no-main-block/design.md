## Context

The renderer calls `pi-gui:get-turn-changes` when a thread opens and when a run starts or stops (`use-turn-changes.ts`). Main answers in `ReviewOwner.getTurnChanges` (`apps/desktop/electron/workbench/review-owner.ts`).

The lag probe wraps every IPC handler in `runner.section(...)` (`wrapIpcRegistrar` in `apps/desktop/electron/diagnostics/lag-probe-core.ts`). `LagProbe.section` times `fn()` and stops when `fn` returns. For an async handler that is its first `await`. So the 140 ms in the recordings is synchronous work before the first `await`.

Before its first `await`, `getTurnChanges` calls `options.validateTask(target)`. In `main.ts` that is `store.snapshot().workspaces.some(...)`. `AppStore.snapshot()` is `structuredClone(this.state)` of the whole app state. The state includes `orchestrationChildren`: every stored child thread with up to 40 transcript messages and up to 80 evidence records. `isTaskCheckout` (used by `getTaskChanges`) does the same copy. `AppStore.getWorkspaceRecords()` already returns the live workspace list, documented "for checks that must not wait on a state copy".

After the first `await`, `listTurns` returns the turns. For each turn without a cached summary, `summarizeGitTreeChanges` starts one `git diff --numstat` with `execFile`. Starting a process is synchronous in Node. `Promise.all` starts all of them in one tick.

## Goals / Non-Goals

**Goals:**

- `get-turn-changes` blocks main for less than 20 ms in total on a 50-file turn, whatever the size of the app state.
- The first read of a thread with many turns does not block main for a long stretch.
- The card and the task summary show the same data as before.

**Non-Goals:**

- Making `AppStore.snapshot()` cheaper for every caller.
- Other handlers that call `snapshot()`.
- A worker or utility process. The measurements below show it is not needed.

## Decisions

### 1. Read the live workspace list in `validateTask` and `isTaskCheckout`

In `main.ts`, replace `store.snapshot().workspaces.some(...)` with `store.getWorkspaceRecords().some(...)` in both options of `new ReviewOwner(...)`. The predicates stay the same. The check only reads, so the live list is safe. This is 4 changed lines.

Alternative considered: make `snapshot()` cheaper (for example, leave out `orchestrationChildren`). That changes every caller, so it is out of scope.

### 2. Limit turn summaries to 4 git processes at a time

In `ReviewOwner`, add `const MAX_TURN_SUMMARY_GIT_RUNS = 4`, a counter of running summaries and a FIFO queue of waiting starts. `turnChangedFiles` starts `summarizeGitTreeChanges` through a private method `limitTurnSummary<T>(run: () => Promise<T>): Promise<T>`. The method runs `run` at once when fewer than 4 summaries run. Otherwise it waits in the queue. When a run settles (success or failure), the next waiting start gets the slot. The cache logic stays as it is: the promise in `turnFiles` is the limited promise, so a second request for the same turn waits on the same run.

Why 4: at most 4 process starts happen in one tick. One start costs 0.5 to 3.5 ms (spike B), so a tick stays under 15 ms, below the 20 ms budget. A limit of 8 was faster in wall time, but 8 starts can reach about 28 ms in one tick.

Alternative considered: a worker or utility process. It is not needed. The git work runs in child processes already. Only the process starts block main.

## Spikes

All spikes ran on this Mac (Darwin, Electron 37.10.3 via `ELECTRON_RUN_AS_NODE=1`, Node 26.4.0) in `/tmp/spike-277`, outside the worktree.

### A. Which handlers are slow in the real recordings

Aggregated main `summary` records in `~/Downloads/lag-results/*/*.jsonl`:

| Section                                | Calls | Average ms | Max ms |
| -------------------------------------- | ----- | ---------- | ------ |
| `ipc:pi-gui:get-turn-changes`          | 474   | 173        | 274    |
| `ipc:pi-gui:list-backlog-repositories` | 204   | 175        | 262    |
| `ipc:pi-gui:list-workspace-files`      | 156   | 8          | 32     |

`list-backlog-repositories` (`main.ts`, `BacklogOwner` option `repositories`) does only `store.snapshot()` plus a filter. It costs the same as `get-turn-changes`. `list-workspace-files` uses `getWorkspacePath` (a live lookup, no copy) and costs 8 ms. This confirms that the state copy is the cost.

### B. Cost of the state copy and of the lookup

- The user's stored data: 424 child threads, 22,343 evidence records, about 260,000 strings, 25 MB as JSON. Transcripts are empty in the stored files.
- `structuredClone` of a state built from that data, in a quiet process: median 31 ms (Electron) and 39 ms (Node). In the running app the same handlers take 165 to 175 ms (spike A). The running app has a larger heap and more state.
- `workspaces.some(...)` on the live list: 0.003 ms per call.
- The copy scales with object and string count, not with bytes: 300 children with 40 transcript messages of 2,000 characters (24 MB) cost only 3.9 ms per call in the app.

### C. The core test fails on current code and passes with decision 1

Scratch clone of this branch at `cb9a935f` in `/tmp/spike-277/app`, `pnpm install --frozen-lockfile`, `pnpm build`. A draft of `turn-changes-main-block.spec.ts` seeded child files in `<userData>/orchestration-children/` and turned the probe on with `PI_GUI_LAG_PROBE=1` and `PI_APP_TEST_LAG_PROBE_INTERVAL_MS=250`.

| Seed                                     | Code       | Calls | Total ms       | Max ms       | Result                  |
| ---------------------------------------- | ---------- | ----- | -------------- | ------------ | ----------------------- |
| 300 children, 40 messages of 2,000 chars | current    | 3     | 11.3           | 3.9          | passes (seed too small) |
| 300 children, 80 evidence records each   | current    | 3     | 90.8           | 31.9         | fails                   |
| 500 children, 80 evidence records each   | current    | 3     | 145.2 to 146.9 | 48.7 to 50.5 | fails, 3 of 3 runs      |
| 500 children, 80 evidence records each   | decision 1 | 3     | 0.23 to 0.25   | 0.15         | passes, 3 of 3 runs     |

The state held all 500 seeded children (`getDesktopState(...).orchestrationChildren.length` was 500). Children whose parent session does not exist are kept. In the same runs `list-backlog-repositories` still took 94 to 123 ms, as expected (out of scope).

With decision 1 applied, the existing tests passed: `turn-changes-card.spec.ts`, `review-turns.spec.ts` and `review-scopes.spec.ts` (10 passed), and `task-summary.spec.ts` (8 passed).

### D. Git process starts

A repository with two trees that differ in 50 files. Time spent inside `execFile` calls started in one tick (Electron):

| Uncached turns started at once | Synchronous ms |
| ------------------------------ | -------------- |
| 1                              | 0.9 to 2.1     |
| 10                             | 7.8 to 9.2     |
| 20                             | 32.6 to 32.9   |
| 30                             | 69.1 to 73.9   |
| 50                             | 172.9 to 190.5 |

Parsing the 50-file `--numstat` output takes less than 0.1 ms. So one 50-file turn is not a problem. A thread with many uncached turns is. The checkpoint store keeps up to 50 turns per thread (`maxRecordsPerTask`). The user's largest thread has 29 turns. The summary cache holds 500 entries, so the burst happens once per thread per app run.

50 uncached turns, longest gap between 1 ms timer ticks, and wall time:

| Limit | Longest gap ms | Wall ms    |
| ----- | -------------- | ---------- |
| none  | 151 to 209     | 179 to 262 |
| 4     | 4.9 to 16.2    | 319 to 344 |
| 8     | 9.1 to 9.3     | 203 to 206 |

### E. The concurrency unit test fails on current code and passes with decision 2

A draft unit test put a counting `git` wrapper first on `PATH`. The wrapper makes a folder per process, appends the number of folders to a file, sleeps 50 ms, runs the real git and removes its folder. `isolatedGitEnvironment` keeps `PATH` and drops only `GIT_*` variables, so the wrapper sees `PI_TEST_*` variables. Current code: peak 50, test fails. With a 4-slot limit: peak 4 in 3 of 3 runs, and all 10 tests in `review-owner.spec.ts` pass.

### F. The scenario commands

The exact `Verified by` commands ran in the scratch clone, with the draft tests named as in the spec. With current `main.ts`, the first scenario's command exited 1. With the 4-slot limit, the third scenario's command exited 0, and the second scenario's command exited 0 (10 passed).

## Risks / Trade-offs

- The first read of a thread with 50 uncached turns takes about 0.33 s instead of about 0.2 s. The cards of such a thread appear a little later, once per app run.
- The live workspace list must not be changed by the check. Both predicates only read it.
- The core test seeds about 500 child files. It starts in about 22 s, which is normal for a core test.

## Left out

- `list-backlog-repositories` and the other backlog handlers that call `store.snapshot()` through `BacklogOwner.repositories` (`main.ts`): 175 ms per call in the recordings. Same fix shape, but out of scope. Possible backlog task.
- Other `store.snapshot()` callers in main (`main.ts` theme and window setup, `window-owner.ts`). Out of scope.
- Making `AppStore.snapshot()` itself cheaper, for example by leaving out `orchestrationChildren`. Out of scope. Possible backlog task.
- `ui-state.write` (average 44 ms) and `state.push` (max 129 ms) in the recordings. Other lag sources, out of scope.
- A worker or utility process for git work. Not needed: spikes C to E show the fixes above remove the block.
