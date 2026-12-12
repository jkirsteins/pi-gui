## ADDED Requirements

### Requirement: A compare command reads a before and an after input

`pnpm --silent --dir apps/desktop run lag-compare -- <before> <after> [--out <file>]` SHALL accept two inputs. Each input is a workload output folder, a run folder or a recording file. The command SHALL write the markdown comparison to `--out`, or else to standard output with nothing else on standard output. With any other number of inputs it SHALL exit non-zero and print its usage to standard error.

#### Scenario: The compare command writes markdown and rejects a wrong number of inputs

- **WHEN** the command `pnpm --silent --dir apps/desktop run lag-compare --` is run with `apps/desktop/tests/fixtures/lag-probe/runs` and `apps/desktop/tests/fixtures/lag-compare/after`
- **THEN** it exits 0 and its standard output equals `apps/desktop/tests/fixtures/lag-compare/compare.expected.md`
- **AND** run again with `--out` to a temporary file, it exits 0 and the file equals the same expected file
- **AND** run with only the first input, and run with three inputs, it exits non-zero each time and its error output contains `Usage: lag-compare <before> <after> [--out <file>]`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-compare.spec.ts -g "the compare command writes markdown and rejects a wrong number of inputs"`

### Requirement: The comparison gives the change per tag, per process and in slow interactions

For main and the renderer, the comparison SHALL give each tag's count, total, p95 and max before and after, with the change, and mark a tag on one side only `new` or `gone`. It SHALL give untagged time on its own line per process, the blocked totals, and the slow interactions in total and per `<event> on <target>`. A side with several runs SHALL use the median of its runs.

#### Scenario: The comparison gives per-tag deltas for main and the renderer

- **WHEN** the comparison is rendered with before = the three runs in `apps/desktop/tests/fixtures/lag-probe/runs` (named `runs`) and after = the one run in `apps/desktop/tests/fixtures/lag-compare/after` (named `after`)
- **THEN** the output equals `apps/desktop/tests/fixtures/lag-compare/compare.expected.md`
- **AND** the output contains the lines `| Main blocked ms | 600 | 250 | -350, -58.3% |`, `Untagged: 50 -> 20 ms (-30, -60.0%)`, `| state.push |  | 1 -> 1 (0) | 280 -> 140 (-140, -50.0%) | 280 -> 140 (-140, -50.0%) | 280 -> 140 (-140, -50.0%) |`, `| ipc:pi-gui:get-turn-changes | new | 0 -> 1 (+1) | 0 -> 90 (+90) | 0 -> 90 (+90) | 0 -> 90 (+90) |`, `| render:sidebar | new | 0 -> 20 (+20) | 0 -> 1240 (+1240) | 0 -> 60 (+60) | 0 -> 100 (+100) |`, `| render:timeline |  | 1 -> 1 (0) | 160 -> 80 (-80, -50.0%) | 160 -> 80 (-80, -50.0%) | 160 -> 80 (-80, -50.0%) |` and `| keydown on composer | new | 0 -> 2 (+2) | 0 -> 130 (+130) |`
- **AND** the row of `session-event:assistantDelta` has the status `gone`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-compare.spec.ts -g "the comparison gives per-tag deltas for main and the renderer"`

### Requirement: The comparison warns when a side was noisy

When any run of a side is noisy (its `workload.json` load sample is busy, or its recording has a busy `load` record), the comparison header SHALL say `Noisy: the machine was busy during the <sides> runs. This comparison is unreliable.`, where `<sides>` is `before`, `after` or `before and after`. When no run is noisy, no line SHALL start with `Noisy:`.

#### Scenario: A noisy side makes the comparison unreliable

- **WHEN** the comparison is rendered with before = `apps/desktop/tests/fixtures/lag-probe/runs` and after = `apps/desktop/tests/fixtures/lag-compare/noisy`, whose load sample is busy
- **THEN** the output contains `Noisy: the machine was busy during the after runs. This comparison is unreliable.`
- **AND** with before = `noisy` and after = `after` it contains `Noisy: the machine was busy during the before runs. This comparison is unreliable.`
- **AND** with both sides `noisy` it contains `Noisy: the machine was busy during the before and after runs. This comparison is unreliable.`
- **AND** with before = `runs` and after = `after` no line starts with `Noisy:`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-compare.spec.ts -g "a noisy side makes the comparison unreliable"`
