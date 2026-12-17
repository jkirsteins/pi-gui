## 1. Parse durations and expensive marks

- [ ] 1.1 In `plugins/lifecycle/src/spec.ts`, add `takesSeconds?: number` and `expensive?: string` to `Scenario`. Parse `- **Takes:** about <number> s|min|h` (pattern in design.md) into seconds, and `- **Expensive:** <why>` into its trimmed text.

## 2. Design gate refuses a scenario without a duration

- [ ] 2.1 In `plugins/lifecycle/test/gates.test.ts`, write "design fails for each scenario without a valid Takes line, and the amend gate does not need it". Add Takes lines to the fixtures of the existing design gate tests so "design passes when the spec validates and every scenario has a check" still passes.
- [ ] 2.2 In `designToBuild` (`plugins/lifecycle/src/gates.ts`), add option `durations?: boolean`. Unless it is `false`, push one failure per scenario with a check and no `takesSeconds`: `<file>:<line> scenario "<name>" does not say how long its check takes. Add a line: - **Takes:** about <number> s|min|h`.
- [ ] 2.3 In `plugins/lifecycle/extensions/lifecycle.ts`, the amend call becomes `designToBuild(snapshot, change, exec, { reviewBar: false, durations: false })`.

## 3. The card shows the cost

- [ ] 3.1 In `plugins/lifecycle/src/state.ts`, add `expensiveFromLifecycle(raw: string | undefined): string[]` (the non-empty strings of `expensiveChecks`, else `[]`) and `readExpensiveChecks(root: string): string[]` that reads `openspec/lifecycle.json` like `readBase`.
- [ ] 3.2 Add `plugins/lifecycle/src/check-cost.ts` with `checkCost(scenarios: Scenario[], projectList: string[])` returning `{ count, totalSeconds, expensive: { scenario: string; command: string; seconds: number; why: string }[] }` and `formatDuration(seconds: number): string` ("under a minute", "about 1 minute", "about <m> minutes"). Group by `verifiedBy`, as in design.md.
- [ ] 3.3 In `designSummary` (`plugins/lifecycle/src/ask.ts`), add a third parameter `projectList: string[] = []`. Put the expensive section first when there are expensive checks, then the Checks line, then the existing parts. Use `codeSpan` for commands.
- [ ] 3.4 In `plugins/lifecycle/extensions/lifecycle.ts` and `src/design-changes.ts`, pass `readExpensiveChecks(root)` to every `designSummary` call.
- [ ] 3.5 Write "the approval summary shows the checks total and no expensive section when no check is expensive" in `plugins/lifecycle/test/ask.test.ts`, and "the approval card lists the project's and the designer's expensive checks first" in `plugins/lifecycle/test/lifecycle-approval.test.ts`.

## 4. Checklist and instructions

- [ ] 4.1 Add the checklist item from the spec to the `design` list in `plugins/lifecycle/src/gate-agent.ts`. Write "the design checklist asks that matrix, pixel and full UI suite checks are marked expensive" in `plugins/lifecycle/test/gate-agent.test.ts`.
- [ ] 4.2 Add the three lines from the role-instructions spec to `plugins/lifecycle/prompts/designer.md`, after the "Verified by" line. Write "the designer states each check's duration, prefers cheap checks and marks expensive ones" and "the cost code and the designer prompt name no project, platform or suite" in `plugins/lifecycle/test/prompts.test.ts`.

## 5. Finish

- [ ] 5.1 Run every scenario check of this change and the whole `plugins/lifecycle` test suite once. Commit and push.
