## Why

The renderer lag probe records each slow interaction with the target's `data-testid`. Some test ids carry project data. For example, `diff-panel-reviewed-${file.path}` carries a repository file path. Users share recordings and lag reports, so the recorded target must not leak file names or other project data. This was raised as a review note on PR #56 (backlog task TASK-249).

## What Changes

- The renderer normalizes the target of an `interaction` record before it goes into the recording.
- A test id that starts with a known dynamic prefix (`diff-panel-reviewed-`, `tree-row-`) is recorded as the bare prefix, for example `diff-panel-reviewed`.
- A test id of an extension workbench tab (`workbench-tab-[...`) is recorded as `workbench-tab-extension`, because it carries a hash of the extension's path and the extension's view id.
- Every other test id, such as `composer` or `timeline-pane`, is recorded as before.

Out of scope: rewriting targets in existing recordings or in the report (`lag-report.ts`), renaming `data-testid` attributes in the UI, and any other record type.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `lag-probe`: the slow interaction record stores a safe target instead of the raw test id.

## Impact

- `apps/desktop/electron/diagnostics/lag-probe-renderer-core.ts` (function `interaction`).
- `apps/desktop/tests/unit/lag-probe.spec.ts` (new unit tests).
