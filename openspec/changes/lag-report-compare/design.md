## Context

`apps/desktop/electron/diagnostics/lag-report.ts` turns lag probe runs (`ReportRun`) into a markdown report. `apps/desktop/scripts/lag-probe/load-runs.ts` (`loadRuns`) reads a recording file, a run folder or a workload output folder (a folder of `run-<n>` folders) into `ReportRun[]`. The multi-run report takes the median across runs of each number (`medianSources`, `medianInteractions`). This change adds a compare command that reads two inputs and prints the change between them.

## Goals / Non-Goals

**Goals:**

- One command compares a before and an after input and writes markdown.
- Per tag and per process: count, total, p95 and max, before and after, with the change.
- Untagged time, total blocked time and slow interactions, before and after.
- A clear warning when either side ran on a busy machine.

**Non-Goals:**

- No change to the probe, the recording format, the workload or the existing report's output.
- No statistical significance test. No charts.
- No comparison of frames, machine load, event-loop delay, phases or busiest sections. Nobody asked for them.

## Decisions

### Capability: `lag-probe`

The delta spec adds requirements to `lag-probe`. That capability owns the `lag-report` command, its analysis and its multi-run medians, and the compare command reuses all three. `lag-workload` owns running the workload, not reading its results. A new capability for one command would split the report rules over two specs.

### Reuse the report's analysis

`lag-report.ts` exports these existing items, unchanged: `analyze`, `median`, `medianSources`, `formatNumber`, `formatPct`, `plural`, `table`, `UNTAGGED`, and the types `RunAnalysis`, `ProcessAnalysis` and `SourceStats`. Spike A shows `analyze`, `median` and `medianSources` give the expected values once exported.

New file `apps/desktop/electron/diagnostics/lag-compare.ts`:

```ts
export interface CompareSide {
  readonly name: string;
  readonly runs: readonly ReportRun[];
}
export function renderLagCompare(before: CompareSide, after: CompareSide): string;
```

It throws `Error("<name> has no runs")` when a side has no runs. It runs `analyze` on every run of each side.

### Values per side

- A side's value is the median across its runs. One run gives its own value.
- Tag stats: `medianSources(analyses, (entry) => entry.main)` and the same for `renderer`. A tag that is not in a side's map counts as 0 for every measure on that side.
- Blocked total per process: `median` of `entry.main.total` (or `entry.renderer.total`).
- Slow interactions total: `median` of `entry.interactions.length`.
- Per interaction key `<name> on <target>`: count is the median across runs of that run's count. The p50 is the median across runs of that run's median duration, 0 for a run without that key. This is the rule of `medianInteractions` in `lag-report.ts`.
- A side is noisy when any of its analyses has `noisy` true. This is the same rule as the report (`workload.loadSample.busy` or a busy `load` record).

### Output format

Change text for a pair of numbers, `change(before, after)`:

- `diff = after - before`. Zero gives `0`. A positive diff gets a leading `+`. Use `formatNumber(diff)`.
- When `before` is not 0 and `diff` is not 0, add `, <pct>` with `pct = formatPct(diff / before * 100)`, with a leading `+` when positive.
- Examples: `-140, -50.0%`, `+90`, `0`.

A cell is `<formatNumber(before)> -> <formatNumber(after)> (<change>)`.

Layout, in this order:

1. `# pi-gui lag comparison`
2. A list with one line per side: `- Before: <name> (label <label>, commit <commit>, <plural(runs, "run")>)` and the same for `After`. Label and commit come from the first run's `workload`. A missing value prints `-`.
3. The line `Each value is the median of a side's runs.`
4. Only when a side is noisy: `Noisy: the machine was busy during the <sides> runs. This comparison is unreliable.` `<sides>` is `before`, `after` or `before and after`.
5. `## Totals` with a table `Measure | Before | After | Change` and the rows `Main blocked ms`, `Renderer blocked ms`, `Slow interactions`. The Change cell is `change(before, after)`. This row is the total count line for slow interactions.
6. `## Main process`, then the line `Untagged: <before> -> <after> ms (<change>)` from the `(untagged)` totals, then the tag table.
7. `## Renderer`, the same way.
8. `## Slow interactions` with a table `Interaction | Status | Count | p50 ms`.

Tag table: columns `Tag | Status | Count | Total ms | p95 ms | Max ms`. Every tag from either side gets a row, including `(untagged)`. Status is `new` when the tag is not in the before map, `gone` when it is not in the after map, else empty. Rows sort by the larger of the two totals, highest first, then by tag name. When neither side has a block for the process, print `No blocks recorded on either side.` instead of the table. The untagged line is always printed.

Interaction table: one row per key from either side, with the same status rule. Rows sort by the larger of the two counts, highest first, then by key. When neither side has an interaction, print `No key presses or clicks of 100 ms or more on either side.` instead of the table.

Sections are joined with a blank line, and the text ends with one newline, like the report.

### Command

`apps/desktop/scripts/lag-probe/compare-cli.ts`, package script `"lag-compare": "jiti scripts/lag-probe/compare-cli.ts"`. It follows `report-cli.ts`: drop `--` arguments, read `--out <file>`, reject other options. It needs exactly two inputs. Otherwise it fails with `Usage: lag-compare <before> <after> [--out <file>]`. Each input becomes `{ name: basename(resolve(input)), runs: await loadRuns([input]) }`. Errors print `lag-compare: <message>` to standard error and set exit code 1.

`pnpm run` prints a banner with the script name and command to standard output before the script runs. So the stdout form of the command is `pnpm --silent --dir apps/desktop run lag-compare -- <before> <after>`. The README shows both this form and `--out`. Review fix round 1 (finding B1) records this.

### Fixtures and expected output

- Before: the existing `apps/desktop/tests/fixtures/lag-probe/runs` (3 runs, label `fixture`, commit `abc1234`, calm, no interactions). It is not changed.
- After: new `apps/desktop/tests/fixtures/lag-compare/after/run-1/` with `workload.json` (`size` `smoke`, `commit` `def5678`, `label` `after`, `phases` `[]`, `loadSample` `{ "busy": false, "otherCpuPct": 10 }`) and a recording `2023-11-14T22-13-20-5001.jsonl`. The recording has a `start` record like the `runs` fixtures, two calm `load` records, and:
  - main block, delay 150: `state.push` 140, untagged 10
  - main block, delay 100: `ipc:pi-gui:get-turn-changes` 90, untagged 10
  - renderer block, delay 100: `render:timeline` 80, untagged 20
  - 20 renderer blocks of `render:sidebar` with untagged 0: 19 with delay 60 and one with delay 100. With 20 blocks, p95 (60) differs from max (100). With fewer than 20 blocks, p95 always equals max (review fix round 1, finding B2).
  - interactions `keydown` on `composer` with durations 120 and 140
  - an `end` record
- Noisy: new `apps/desktop/tests/fixtures/lag-compare/noisy/run-1/`, a copy of the after recording with a `workload.json` whose `label` is `noisy` and `loadSample` is `{ "busy": true, "otherCpuPct": 90 }`.
- Expected: new `apps/desktop/tests/fixtures/lag-compare/compare.expected.md`, the output for before = `runs` and after = `after`. Write it by hand from this design, not by copying the program's output:

```markdown
# pi-gui lag comparison

- Before: runs (label fixture, commit abc1234, 3 runs)
- After: after (label after, commit def5678, 1 run)

Each value is the median of a side's runs.

## Totals

| Measure             | Before | After | Change         |
| ------------------- | ------ | ----- | -------------- |
| Main blocked ms     | 600    | 250   | -350, -58.3%   |
| Renderer blocked ms | 200    | 1340  | +1140, +570.0% |
| Slow interactions   | 0      | 2     | +2             |

## Main process

Untagged: 50 -> 20 ms (-30, -60.0%)

| Tag                          | Status | Count                | Total ms                  | p95 ms                    | Max ms                    |
| ---------------------------- | ------ | -------------------- | ------------------------- | ------------------------- | ------------------------- |
| state.push                   |        | 1 -> 1 (0)           | 280 -> 140 (-140, -50.0%) | 280 -> 140 (-140, -50.0%) | 280 -> 140 (-140, -50.0%) |
| session-event:assistantDelta | gone   | 1 -> 0 (-1, -100.0%) | 270 -> 0 (-270, -100.0%)  | 270 -> 0 (-270, -100.0%)  | 270 -> 0 (-270, -100.0%)  |
| ipc:pi-gui:get-turn-changes  | new    | 0 -> 1 (+1)          | 0 -> 90 (+90)             | 0 -> 90 (+90)             | 0 -> 90 (+90)             |
| (untagged)                   |        | 2 -> 2 (0)           | 50 -> 20 (-30, -60.0%)    | 30 -> 10 (-20, -66.7%)    | 30 -> 10 (-20, -66.7%)    |

## Renderer

Untagged: 40 -> 20 ms (-20, -50.0%)

| Tag             | Status | Count         | Total ms                | p95 ms                  | Max ms                  |
| --------------- | ------ | ------------- | ----------------------- | ----------------------- | ----------------------- |
| render:sidebar  | new    | 0 -> 20 (+20) | 0 -> 1240 (+1240)       | 0 -> 60 (+60)           | 0 -> 100 (+100)         |
| render:timeline |        | 1 -> 1 (0)    | 160 -> 80 (-80, -50.0%) | 160 -> 80 (-80, -50.0%) | 160 -> 80 (-80, -50.0%) |
| (untagged)      |        | 1 -> 1 (0)    | 40 -> 20 (-20, -50.0%)  | 40 -> 20 (-20, -50.0%)  | 40 -> 20 (-20, -50.0%)  |

## Slow interactions

| Interaction         | Status | Count       | p50 ms          |
| ------------------- | ------ | ----------- | --------------- |
| keydown on composer | new    | 0 -> 2 (+2) | 0 -> 130 (+130) |
```

The before values come from spike B. Spike D checked the after values of the `render:sidebar` rows. The two list lines are one block, so the blank line comes after them.

## Spikes

- **A. Reuse works.** A copy of `lag-report.ts` in `/tmp/lagcmp-spike` with `analyze`, `median` and `medianSources` exported, run with the repository's `jiti`. `loadRuns(["tests/fixtures/lag-probe/runs"])` gives 3 runs (`run-1`, `run-2`, `run-3`) and `loadRuns(["tests/fixtures/lag-probe/runs/run-1"])` gives 1 run. The median main total is 600 for the 3 runs. Workload label `fixture`, commit `abc1234`, no run noisy.
- **B. Before values.** Main median sources: `state.push` blocks 1, total 280, p95 280, max 280; `session-event:assistantDelta` 1, 270, 270, 270; `(untagged)` 2, 50, 30, 30. Renderer median total 200, `render:timeline` 1, 160, 160, 160, `(untagged)` 1, 40, 40, 40. No interactions in any run.
- **C. Test command.** After `pnpm install --frozen-lockfile`, `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-report.spec.ts -g "several runs get per-run rows and medians|the report command writes a file"` passed 2 tests in 1.2 s from the repository root. A `-g` that matches no test exits 1, so a scenario command fails until its test exists.
- **D. Review fix round 1.** `pnpm --dir apps/desktop run lag-compare -- <runs> <after>` prints 4 pnpm lines (blank, `> @pi-gui/desktop@1.0.1 lag-compare ...`, `> jiti ...`, blank) before `# pi-gui lag comparison`. With `pnpm --silent` the output equals `compare.expected.md` with no diff. With `--silent` and one input, it exits 1 and standard error has only `lag-compare: Usage: ...`. A scratch copy of the after fixture with the 20 `render:sidebar` blocks, rendered with the current `renderLagCompare`, differs from the old expected file in exactly two lines: `| Renderer blocked ms | 200 | 1340 | +1140, +570.0% |` and the new row `| render:sidebar | new | 0 -> 20 (+20) | 0 -> 1240 (+1240) | 0 -> 60 (+60) | 0 -> 100 (+100) |`, first in the renderer table.
- Percentages in the fixture avoid exact halves at one decimal (such as -43.75), because `formatPct` rounds halves toward positive infinity.

## Risks / Trade-offs

- Medians hide spread between runs. The header says values are medians. A significance test is out of scope.
- The tag table lists every tag, with no top-N cut. A cut could hide a `gone` tag. Real runs have a few dozen tags, so the table stays readable.
