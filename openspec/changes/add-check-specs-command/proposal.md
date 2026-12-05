## Why

Every scenario in `openspec/specs` names a "Verified by" command, but the only thing that runs them is the build gate, and only for the scenarios of one change. Nothing proves that the accepted specs as a whole still hold. CI and agents need one command that runs every check of the main specs and fails when any of them fails.

## What Changes

- Add `plugins/lifecycle/bin/check-specs.mjs`, next to the existing `bin/check.mjs` runner. Run from the repository root, it reads every scenario under `openspec/specs` with the plugin's own spec parser (`src/spec.ts`), runs each "Verified by" command, and prints one line per scenario saying pass or fail with the scenario name.
- A command shared by several scenarios runs once; every scenario that shares it gets its line.
- It exits 1 when any check fails or any scenario has no check, and 0 otherwise.
- Add `plugins/lifecycle/test/check-specs.test.ts` covering the behaviour above against fixture repositories.

## Capabilities

### New Capabilities

- `spec-checks`: one command that runs every "Verified by" check of the repository's main specs and reports and fails on any scenario that does not hold.

### Modified Capabilities

(none)

## Impact

- New file `plugins/lifecycle/bin/check-specs.mjs` and test `plugins/lifecycle/test/check-specs.test.ts`.
- Reuses `plugins/lifecycle/src/spec.ts` unchanged. No new dependencies. No change to the gates or to CI workflows.
