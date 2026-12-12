## 1. Safe interaction targets

- [x] 1.1 Write the unit tests in `apps/desktop/tests/unit/lag-probe.spec.ts` named "a test id with a file path is recorded as its prefix" and "other test ids are recorded unchanged". Drive `createRendererLagProbe` (use `rendererHarness`) with fake `LagEventEntry` objects (`name: "click"`, `duration: 150`) and read the `interaction` records from the sink. Confirm the first fails before the fix.
- [x] 1.2 In `apps/desktop/electron/diagnostics/lag-probe-renderer-core.ts`, add `DYNAMIC_TEST_ID_PREFIXES = ["diff-panel-reviewed-", "tree-row-"]` and a function `safeInteractionTarget(target)` that applies the rule in `design.md`. Use it in `interaction`.
- [x] 1.3 Run the two unit tests and the e2e test "a slow key press is recorded with its target". All pass.

## Review fix round 1

- [x] R1.1 Write the failing test first. In `apps/desktop/tests/unit/lag-probe.spec.ts`, inside the `"lag probe core"` describe block, after the test "other test ids are recorded unchanged", add a test named exactly "an extension workbench tab is recorded without its ids". Import `toolRefId` from `"../../contracts/workbench"`. Build the id as ``workbench-tab-${toolRefId({ kind: "extension", extensionId: "0123456789abcdef01234567", viewId: "private-project" })}``. Call the existing helper `recordedTargets([id])`. Assert `expect(targets).toEqual(["workbench-tab-extension"])` and `expect(targets.join(" ")).not.toMatch(/0123456789abcdef01234567|private-project/)`. Run it and see it fail: today the raw id is recorded unchanged.
- [x] R1.2 In `apps/desktop/electron/diagnostics/lag-probe-renderer-core.ts`, replace `DYNAMIC_TEST_ID_PREFIXES` with:
  ```ts
  const DYNAMIC_TEST_IDS: readonly (readonly [prefix: string, target: string])[] = [
    ["diff-panel-reviewed-", "diff-panel-reviewed"],
    ["tree-row-", "tree-row"],
    ["workbench-tab-[", "workbench-tab-extension"],
  ];
  ```
  In `safeInteractionTarget`, find the first entry whose prefix the test id starts with, and return its `target`; with no match return the test id unchanged. Keep the tag name and `unknown` fallback as it is.
- [x] R1.3 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/lag-probe.spec.ts`. All tests pass, including "a test id with a file path is recorded as its prefix", "other test ids are recorded unchanged" (still has `workbench-tab-files`) and the new test. Run `pnpm --dir apps/desktop run typecheck`; it passes.
- [x] R1.4 Commit the test, the fix and the edited change files under `openspec/changes/lag-probe-safe-targets/` (proposal.md, design.md, tasks.md, specs/lag-probe/spec.md) together, and push.
