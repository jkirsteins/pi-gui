## 1. Bring the branch up to date

- [x] 1.1 Merge `origin/jk` into this branch with `git fetch origin jk && git merge origin/jk` (no rebase, no force-push). The deltas in this change copy requirement text from `origin/jk`, and the worktree is about 680 commits behind it.

## 2. Plugin label

- [x] 2.1 In `plugins/lifecycle/test/stages.test.ts`, add the test "the monitor stage is labelled Merge and keeps its id": `STAGES` deep-equals `["discuss","design","build","pr","review","monitor","done"]`, `isStage("monitor")` is true, `isStage("merge")` is false, `stageLabel("monitor")` is "Merge". Run it and see it fail.
- [x] 2.2 In `plugins/lifecycle/src/stages.ts`, set `LABELS.monitor` to `"Merge"`. Change nothing else in the plugin's source.
- [x] 2.3 Update the old-label assertions to `[Merge]`: `plugins/lifecycle/test/roles.test.ts` (test "a merge-ready lead is named Ready"), `plugins/lifecycle/test/merge-ready.test.ts` (test "merge readiness is refreshed only in monitor"), `plugins/lifecycle/test/lifecycle-merge-ready.test.ts` (test "a lead turn settling in monitor renames the lead by readiness"). Run `node plugins/lifecycle/bin/check.mjs` on each of the three files and on `stages.test.ts`.

## 3. Prompts

- [x] 3.1 In `plugins/lifecycle/test/prompts.test.ts`, change the three `section(..., "Monitor")` lookups to `"Merge"` (and the "Monitor lacks" message to "Merge lacks"). Add the test "the lead's prompts call the monitor stage Merge": `lead.md` contains `## Merge\n` and not `## Monitor\n`; the Merge section matches `/called Merge/` and ``/`set_stage` id stays `monitor`/``; `workflow-lead.md` contains "Merge section" and not "Monitor section". Run it and see it fail.
- [x] 3.2 In `plugins/lifecycle/prompts/lead.md`, rename `## Monitor` to `## Merge`. Add as the first bullet of that section: ``- In the app this stage is called Merge. Its `set_stage` id stays `monitor`.`` Leave every lowercase `monitor` stage id in the prompts unchanged.
- [x] 3.3 In `plugins/lifecycle/prompts/workflow-lead.md`, replace "the Monitor section" with "the Merge section" and "the Monitor section's steps" with "the Merge section's steps".
- [x] 3.4 Run `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts` and see every test pass.

## 4. Desktop title parser and badge

- [x] 4.1 In `apps/desktop/tests/unit/stage-title.spec.ts`, add the test "merge and old monitor tags are split off as merge": `"[Merge] Ship it"` and `"[Monitor] Ship it"` give `{ stage: "Merge", title: "Ship it" }`; `"[Monitor] TASK-9: Ship it"` gives `{ stage: "Merge", backlogTask: "TASK-9", title: "Ship it" }`. Run it and see it fail.
- [x] 4.2 In `apps/desktop/src/features/threads/stage-title.ts`, replace `"Monitor"` with `"Merge"` in `STAGES`. Add `const LEGACY: Record<string, ThreadStage> = { Monitor: "Merge" };`, build `TAGGED` from `[...STAGES, ...Object.keys(LEGACY)]`, and in `splitStageTitle()` return `LEGACY[stage] ?? stage` as the stage. Fix any type error from `ThreadStage` losing `"Monitor"` (`pnpm --filter @pi-gui/desktop exec tsc --noEmit` or the repo's typecheck script).
- [x] 4.3 In `apps/desktop/tests/core/sidebar-stage-badge.spec.ts`, add the test "merge badge reads merge for new and old titles": seed threads titled "[Merge] Land the fix" and "[Monitor] Old watch" the same way the existing tests seed "[Ready]" and "[Merged]" threads; assert two `.session-row__stage--merge` badges, each with text "Merge" and `title` and `aria-label` "Stage: Merge"; assert zero `.session-row__stage--monitor` elements; assert neither row's title text contains "[Monitor]" or "[Merge]".
- [x] 4.4 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/stage-title.spec.ts apps/desktop/tests/unit/thread-groups.spec.ts` and `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge`. All pass.

## 5. Final checks

- [x] 5.1 Run `git grep -n '"Monitor"\|\[Monitor\]\|## Monitor\|Monitor section' -- plugins apps/desktop/src`. The only hits are the `LEGACY` map in `stage-title.ts` and the `[Monitor]` inputs in tests.
- [x] 5.2 Run every scenario's "Verified by" command of this change and see each pass.
