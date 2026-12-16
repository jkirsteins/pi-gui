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

## Review fix round 1

- [x] R1.1 Scope the Merge badge checks to each row and check visibility. In `apps/desktop/tests/core/sidebar-stage-badge.spec.ts`, test "merge badge reads merge for new and old titles": delete the global `badges` locator, its `toHaveCount(2)` and its `for` loop. In the existing `for (const text of ["Land the fix", "Old watch"])` loop, after `await expect(row).toHaveCount(1);`, add `const badge = row.locator(".session-row__stage--merge");`, then `await expect(badge).toHaveCount(1);`, `await expect(badge).toBeVisible();`, `await expect(badge).toHaveText("Merge");`, `await expect(badge).toHaveAttribute("title", "Stage: Merge");`, `await expect(badge).toHaveAttribute("aria-label", "Stage: Merge");`. Keep the `.session-row__stage--monitor` count-0 check and the title-text check. Why it failed before: the reviewer hid the "[Monitor] Old watch" row's badge with CSS and the global count still passed. `toBeVisible()` on that row's own badge fails in that case. Run `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge --grep "merge badge reads merge for new and old titles"`.
- [x] R1.2 Make the failed-command case prove that the exit code decides. In `plugins/lifecycle/test/merge-ready.test.ts`, test "merge readiness is refreshed only in monitor", change `const broken = fakeExec({ code: 1, stdout: "" });` to `const broken = fakeExec({ code: 1, stdout: pr() });`. Change nothing else. Why it failed before: with empty stdout, `isMergeReady("")` is false anyway, so removing `result.code === 0` in `plugins/lifecycle/src/merge-ready.ts:81` went unnoticed. With ready JSON and exit 1, that mutation gives `[Ready] ship it` and the test fails. Run `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/merge-ready.test.ts "merge readiness is refreshed only in monitor"`.
- [x] R1.3 Check real level-two headings. In `plugins/lifecycle/test/prompts.test.ts`, test "the lead's prompts call the monitor stage Merge", replace `assert.ok(lead.includes("## Merge\n"));` with `assert.match(lead, /^## Merge$/m);` and replace `assert.ok(!lead.includes("## Monitor\n"));` with `assert.doesNotMatch(lead, /^#{1,6}[ \t]+Monitor\b/m);`. Change nothing else. Why it failed before: `includes("## Merge\n")` also matches `### Merge`, and `includes("## Monitor\n")` misses `## Monitor ##`. `/^## Merge$/m` matches only an exact level-two heading line, and the second regex rejects a Monitor heading at any level or with closing hashes. Run `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead's prompts call the monitor stage Merge"`.

No finding was refuted. No fix changes a scenario's WHEN, THEN or Verified by command; all three change only test code.

## Review fix round 2

- [x] R2.1 Check headings with a real Markdown parser, not with line patterns. This closes the whole class: indented headings, setext headings (`Monitor` over `-------`), closing hashes, and headings nested in quotes or lists.
  1. Declare the parser. In the root `package.json` `devDependencies`, add `"marked": "18.0.11"`. This is the version `pnpm-lock.yaml` already resolves; today it reaches `node_modules/marked` only through another package (`.npmrc` has `node-linker=hoisted`). Run `pnpm install` and commit `package.json` and `pnpm-lock.yaml`.
  2. In `plugins/lifecycle/test/prompts.test.ts`, add `import { marked } from "marked";` next to the other imports. Add this helper below `section()`:
     ```ts
     function headings(text: string): { depth: number; text: string }[] {
       const found: { depth: number; text: string }[] = [];
       marked.walkTokens(marked.lexer(text), (token) => {
         if (token.type === "heading") found.push({ depth: token.depth, text: token.text.trim() });
       });
       return found;
     }
     ```
  3. In the test "the lead's prompts call the monitor stage Merge", replace the two lines `assert.match(lead, /^## Merge$/m);` and `assert.doesNotMatch(lead, /^#{1,6}[ \t]+Monitor\b/m);` with:
     ```ts
     const leadHeadings = headings(lead);
     assert.equal(leadHeadings.filter((h) => h.depth === 2 && h.text === "Merge").length, 1);
     assert.deepEqual(
       leadHeadings.filter((h) => h.text === "Merge" && h.depth !== 2),
       [],
     );
     assert.deepEqual(
       leadHeadings.filter((h) => /^Monitor\b/.test(h.text)),
       [],
     );
     ```
     Keep the rest of the test (`section(lead, "Merge")` and the `workflow-lead.md` checks) unchanged.
  - Why it fails before the fix: the current regex needs `#` at the start of the line, so `  ## Monitor` and a setext `Monitor` heading pass. Spike (`/tmp/mdspike/s.mjs`, marked 18.0.11): `marked.lexer` + `walkTokens` gives a depth-2 heading "Monitor" for `## Monitor ##`, `  ## Monitor`, `Monitor\n-------`, `> ## Monitor` and a heading inside a list item; it gives depth 3 for `### Merge`; it gives no heading for a 4-space indented code line or a fenced block. So each reviewer variant fails the new assertions, and code samples do not cause false failures.
  - Run `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead's prompts call the monitor stage Merge"` on the unchanged prompt (passes). Then insert each of `  ## Monitor\n` and `Monitor\n-------\n` before `## Discuss` in `lead.md` in turn (it fails each time), and revert.

No finding was refuted. No scenario's WHEN, THEN or Verified by command changes. The fix changes test code and adds a dev dependency.
