## 1. Parse durations and expensive marks

- [x] 1.1 In `plugins/lifecycle/src/spec.ts`, add `takesSeconds?: number` and `expensive?: string` to `Scenario`. Parse `- **Takes:** about <number> s|min|h` (pattern in design.md) into seconds, and `- **Expensive:** <why>` into its trimmed text.

## 2. Design gate refuses a scenario without a duration

- [x] 2.1 In `plugins/lifecycle/test/gates.test.ts`, write "design fails for each scenario without a valid Takes line, and the amend gate does not need it". Add Takes lines to the fixtures of the existing design gate tests so "design passes when the spec validates and every scenario has a check" still passes.
- [x] 2.2 In `designToBuild` (`plugins/lifecycle/src/gates.ts`), add option `durations?: boolean`. Unless it is `false`, push one failure per scenario with a check and no `takesSeconds`: `<file>:<line> scenario "<name>" does not say how long its check takes. Add a line: - **Takes:** about <number> s|min|h`.
- [x] 2.3 In `plugins/lifecycle/extensions/lifecycle.ts`, the amend call becomes `designToBuild(snapshot, change, exec, { reviewBar: false, durations: false })`.

## 3. The card shows the cost

- [x] 3.1 In `plugins/lifecycle/src/state.ts`, add `expensiveFromLifecycle(raw: string | undefined): string[]` (the non-empty strings of `expensiveChecks`, else `[]`) and `readExpensiveChecks(root: string): string[]` that reads `openspec/lifecycle.json` like `readBase`.
- [x] 3.2 Add `plugins/lifecycle/src/check-cost.ts` with `checkCost(scenarios: Scenario[], projectList: string[])` returning `{ count, totalSeconds, expensive: { scenario: string; command: string; seconds: number; why: string }[] }` and `formatDuration(seconds: number): string` ("under a minute", "about 1 minute", "about <m> minutes"). Group by `verifiedBy`, as in design.md.
- [x] 3.3 In `designSummary` (`plugins/lifecycle/src/ask.ts`), add a third parameter `projectList: string[] = []`. Put the expensive section first when there are expensive checks, then the Checks line, then the existing parts. Use `codeSpan` for commands.
- [x] 3.4 In `plugins/lifecycle/extensions/lifecycle.ts` and `src/design-changes.ts`, pass `readExpensiveChecks(root)` to every `designSummary` call.
- [x] 3.5 Write "the approval summary shows the checks total and no expensive section when no check is expensive" in `plugins/lifecycle/test/ask.test.ts`, and "the approval card lists the project's and the designer's expensive checks first" in `plugins/lifecycle/test/lifecycle-approval.test.ts`.

## 4. Checklist and instructions

- [x] 4.1 Add the checklist item from the spec to the `design` list in `plugins/lifecycle/src/gate-agent.ts`. Write "the design checklist asks that matrix, pixel and full UI suite checks are marked expensive" in `plugins/lifecycle/test/gate-agent.test.ts`.
- [x] 4.2 Add the three lines from the role-instructions spec to `plugins/lifecycle/prompts/designer.md`, after the "Verified by" line. Write "the designer states each check's duration, prefers cheap checks and marks expensive ones" and "the cost code and the designer prompt name no project, platform or suite" in `plugins/lifecycle/test/prompts.test.ts`.

## 5. Finish

- [x] 5.1 Run every scenario check of this change and the whole `plugins/lifecycle` test suite once. Commit and push.

## Review fix round 1

- [x] R1.1 (Rule 2: the desktop card shows only the tabs, so the user never sees the total or the expensive checks; `apps/desktop/src/features/conversation/question-content.tsx:15` returns only the tabs when a confirm has them.) Add a "Checks" tab.
  - In `plugins/lifecycle/src/ask.ts`, move the code that builds the expensive section and the Checks line out of `designSummary` into `export function checksSection(changeDir: string, projectList: string[]): { markdown: string; expensive: number }`. `markdown` is the expensive section (when there is one), a blank line, and the Checks line. `designSummary` pushes `checksSection(...).markdown` as its first part instead, so its output does not change.
  - Add `export function checksTab(changeDir: string, projectList: string[]): DesignTab` that returns `{ label: expensive > 0 ? \`Checks (${expensive} expensive)\` : "Checks", markdown }` from `checksSection`.
  - In `plugins/lifecycle/extensions/lifecycle.ts`, in the design approval block (around line 2072), compute once: `const projectList = readExpensiveChecks(root);`, `const summary = designSummary(shownDir, next.change, projectList);`, `const usual = [checksTab(shownDir, projectList), ...designTabs(shownDir)];`. Pass `summary` to `designChanges` (see R1.2). Set `tabs: changes ? [changes.tab, ...usual] : usual` and the message to `changes ? changes.message : summary`.
  - Do not change the amend card (around line 1730): it keeps `tabs: [changes.tab]`.
  - In `plugins/lifecycle/test/lifecycle-approval.test.ts` "set_stage asks to approve the design with the change as tabs", compare the tabs with `[checksTab(dir, []), ...designTabs(dir)]`. In `plugins/lifecycle/test/lifecycle-rework.test.ts` "a re-approval asks with the reason and the changes before the usual tabs", the usual tabs are `[checksTab(dir, []), ...designTabs(dir)]` too. Update any other test that compares the approval tabs with `designTabs(...)` alone the same way.
  - Write the test "the Checks tab comes first, and right after Changes on a re-approval" in `plugins/lifecycle/test/lifecycle-rework.test.ts`, exactly as the new scenario in `specs/design-gate/spec.md` says. Use the file's `setup` harness and add `openspec/lifecycle.json` with `{"base": "main", "expensiveChecks": ["run-ui-suite"]}` to its files. It fails before the fix because the card has no "Checks" tab.
- [x] R1.2 (Rule 3: dropping `readExpensiveChecks(root)` from the re-approval summary passes every check.) Remove the second call so there is nothing to drop.
  - In `plugins/lifecycle/src/design-changes.ts`, change `designChanges` to `designChanges(root, change, reason, current = changeDir(root, change), summary = "")`. Its `message` becomes `summary ? \`${head}\n\n${summary}\` : head`. Remove the imports of `designSummary` and `readExpensiveChecks` from this file.
  - In `plugins/lifecycle/extensions/lifecycle.ts`, the design approval call becomes `designChanges(root, next.change, next.reworkReason, shownDir, summary)` with the `summary` from R1.1. The amend call stays `designChanges(snapshot, change, reason, shownDir)`.
  - In `plugins/lifecycle/test/design-changes.test.ts` "a reopened spec without requirement or scenario changes says so", call `designChanges(root, "greeting", "Only the design changed", changeDir(root, "greeting"), designSummary(change, "greeting"))` so its two message assertions stay as they are. Pass the summary the same way in any other test that reads `.message`.
  - The new test of R1.1 proves the re-approval message carries the project's list: it checks "The project lists checks that contain `run-ui-suite` as expensive." on the second card.
- [x] R1.3 (Rule 1: a Takes line inside a fenced code block is taken as the scenario's duration; the reviewer reproduced `{ ok: true, failures: [] }` in `/tmp/cheap-scenario-review.uxN4A7`.) Ignore scenario metadata inside fences.
  - In `plugins/lifecycle/src/spec.ts`, add `function nextFence(fence: string | undefined, line: string): string | undefined` with the open and close rules that `reviewBar` uses today (a `FENCE` match opens; a match with the same character, at least the same length and nothing after it closes). Make `reviewBar` use it.
  - In `parseChange`, keep `let fence: string | undefined` per file. For each line, compute `const inFence = fence !== undefined || FENCE.test(text)` and then `fence = nextFence(fence, text)`. In the `else if (scenario)` branch, return early when `inFence`, so `Verified by`, `Takes` and `Expensive` lines inside a fence are ignored.
  - Extend `plugins/lifecycle/test/gates.test.ts` "design fails for each scenario without a valid Takes line, and the amend gate does not need it" to the reworded scenario: add a fifth scenario whose only Takes line, `- **Takes:** about 4 s`, sits between two ```` ``` ```` lines before its `Verified by` line, and expect exactly three failures. It fails before the fix because the fenced line counts.
- [x] R1.4 (Rule 3: the scenario "Every card shows the total" passes when the shared check uses the smallest Takes instead of the largest, because 150 s and 160 s both round to 3 minutes.) In `plugins/lifecycle/test/ask.test.ts` "the approval summary shows the checks total and no expensive section when no check is expensive", change the two Takes lines of `node a.mjs` to `about 20 s` and `about 80 s`, as the reworded scenario says. Largest: 80 + 120 = 200 s, "about 3 minutes". Smallest would give 140 s ("about 2 minutes") and a plain sum 220 s ("about 4 minutes"), so both mutations fail.
- [x] R1.5 (Rule 3: changing the real amend call to `durations: true` passes every check, because the amend test's scenarios all carry Takes lines.) In `plugins/lifecycle/test/lifecycle-amend.test.ts` "an amendment runs only the checks of added and changed scenarios and asks with the changes", write the added scenario "Wave on return" without a Takes line: add a helper `const bare = (name: string, when: string, check: string) => \`#### Scenario: ${name}\n\n- **WHEN** ${when}\n- **THEN** it works\n- **Verified by:** \\\`${check}\\\`\n\`;` and use it for "Wave on return" only. Keep `scenario(...)` (with Takes) for the approved scenarios, so the design gate in `approved(...)` still passes and the unchanged scenarios stay unchanged. It fails with `durations: true` because the amend script gate then refuses "Wave on return".
- [x] R1.6 Commit the edited `openspec/changes/cheap-scenario-checks/specs/design-gate/spec.md` together with these fixes. Run every scenario check of this change once, then push.

Refuted findings: none.
