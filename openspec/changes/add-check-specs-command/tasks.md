## 1. Tests first

- [x] 1.1 Write `plugins/lifecycle/test/check-specs.test.ts` with the five named tests from `specs/spec-checks/spec.md`, building fixture repositories in a temp folder; confirm they fail before the script exists (`node --test plugins/lifecycle/test/check-specs.test.ts` exits non-zero)

## 2. Command

- [x] 2.1 Add `plugins/lifecycle/bin/check-specs.mjs`: parse `openspec/specs` with `parseChange` from `../src/spec.ts`, run each distinct command once with `bash -lc` in the working directory, print one pass/fail line per scenario, write failing output to stderr, exit 1 on any failure or missing check; verify each scenario's "Verified by" command exits 0
- [x] 2.2 Run `node plugins/lifecycle/bin/check-specs.mjs` from the repository root and confirm it exits 0 with one pass line per scenario of `openspec/specs`
- [x] 2.3 Run the whole plugin suite (`cd plugins/lifecycle && npm test`) and confirm it passes
