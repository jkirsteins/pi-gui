## 1. The comparison gives per-tag deltas

- [x] 1.1 Create the fixture `apps/desktop/tests/fixtures/lag-compare/after/run-1/` as described in design.md, "Fixtures and expected output": `workload.json` and `2023-11-14T22-13-20-5001.jsonl`. Copy the `start`, `load` and `end` record shapes from `apps/desktop/tests/fixtures/lag-probe/runs/run-1/2023-11-14T22-13-20-4001.jsonl`, with `at` values in a new range (for example 1700005000000 onwards). Each block record has `busy: false` and `focused: true`, and the renderer block and the interactions have `windowId: 1`. Each interaction has `inputDelay` 10 and `processing` its duration minus 20.
- [x] 1.2 Create `apps/desktop/tests/fixtures/lag-compare/compare.expected.md` by hand with the exact text in design.md.
- [x] 1.3 Create `apps/desktop/tests/unit/lag-compare.spec.ts` with `test.describe("lag compare", ...)` and the test "the comparison gives per-tag deltas for main and the renderer". Build the sides with `{ name: "runs", runs: await loadRuns([<lag-probe/runs>]) }` and `{ name: "after", runs: await loadRuns([<lag-compare/after>]) }`, call `renderLagCompare`, and assert what the scenario says: equality with the expected file, each listed line in `output.split("\n")`, and the `gone` status on the `session-event:assistantDelta` row.
- [x] 1.4 Run the scenario's command. Confirm it fails (the module does not exist yet).
- [x] 1.5 In `apps/desktop/electron/diagnostics/lag-report.ts`, add `export` to `analyze`, `median`, `medianSources`, `formatNumber`, `formatPct`, `plural`, `table`, `UNTAGGED` and the interfaces `RunAnalysis`, `ProcessAnalysis` and `SourceStats`. Change nothing else.
- [x] 1.6 Create `apps/desktop/electron/diagnostics/lag-compare.ts` with `CompareSide` and `renderLagCompare(before, after)` following design.md, "Values per side" and "Output format".
- [x] 1.7 Run the scenario's command. It passes. Run all of `apps/desktop/tests/unit/lag-report.spec.ts` to confirm the report did not change.

## 2. A noisy side makes the comparison unreliable

- [x] 2.1 Create the fixture `apps/desktop/tests/fixtures/lag-compare/noisy/run-1/`: a copy of the after recording and a `workload.json` like the after one with `label` `noisy` and `loadSample` `{ "busy": true, "otherCpuPct": 90 }`.
- [x] 2.2 Add the test "a noisy side makes the comparison unreliable" to `lag-compare.spec.ts`, covering the four cases of the scenario. Run the scenario's command. Confirm it fails if the noisy line is not written yet, then make it pass.

## 3. The compare command

- [x] 3.1 Add the test "the compare command writes markdown and rejects a wrong number of inputs" to `lag-compare.spec.ts`. Spawn the CLI like `reportCli` in `lag-report.spec.ts`: `spawnSync(jiti, ["scripts/lag-probe/compare-cli.ts", ...args], { cwd: desktopDir, encoding: "utf8" })`. Pass the inputs as absolute paths. Use a `mkdtempSync` folder for `--out` and remove it in `finally`. Assert what the scenario says.
- [x] 3.2 Run the scenario's command. Confirm it fails.
- [x] 3.3 Create `apps/desktop/scripts/lag-probe/compare-cli.ts` as described in design.md, "Command", and add `"lag-compare": "jiti scripts/lag-probe/compare-cli.ts"` to the scripts of `apps/desktop/package.json`, next to `lag-report`.
- [x] 3.4 Run the scenario's command. It passes.

## 4. Docs and checks

- [x] 4.1 In `apps/desktop/README.md`, after the paragraph about the scripted workload's options, add a short paragraph and example: `pnpm --dir apps/desktop run lag-compare -- <before folder> <after folder> --out compare.md` compares two workload output folders (or run folders or recordings). It gives per-tag, untagged, total and slow interaction changes for main and the renderer, uses the median of each side's runs, and says when a side was noisy.
- [x] 4.2 Run all of `apps/desktop/tests/unit/lag-compare.spec.ts` and `apps/desktop/tests/unit/lag-report.spec.ts`. Run the repository's typecheck and lint from `docs/ci-baseline.md` for the changed files.
