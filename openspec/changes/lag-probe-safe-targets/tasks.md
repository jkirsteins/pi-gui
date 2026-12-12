## 1. Safe interaction targets

- [x] 1.1 Write the unit tests in `apps/desktop/tests/unit/lag-probe.spec.ts` named "a test id with a file path is recorded as its prefix" and "other test ids are recorded unchanged". Drive `createRendererLagProbe` (use `rendererHarness`) with fake `LagEventEntry` objects (`name: "click"`, `duration: 150`) and read the `interaction` records from the sink. Confirm the first fails before the fix.
- [x] 1.2 In `apps/desktop/electron/diagnostics/lag-probe-renderer-core.ts`, add `DYNAMIC_TEST_ID_PREFIXES = ["diff-panel-reviewed-", "tree-row-"]` and a function `safeInteractionTarget(target)` that applies the rule in `design.md`. Use it in `interaction`.
- [x] 1.3 Run the two unit tests and the e2e test "a slow key press is recorded with its target". All pass.
