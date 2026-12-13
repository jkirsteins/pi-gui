## 0. Set up

- [ ] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes.
- [ ] 0.2 Run `pnpm install` at the repository root. The worktree has no `node_modules`.

All paths below are under `plugins/lifecycle/` unless they start with `openspec/`.

## 1. Tests first (each new test fails before sections 3 and 4)

The default review bar used by the fixtures is the text `## Review bar\n\nLogic only.\n`.

- [ ] 1.1 `test/gates.test.ts`:
  - In `worktree(spec)`, when `spec` is given, also write `openspec/changes/c1/design.md` with the default review bar.
  - In "design passes above the size threshold with a Size section, and at the threshold without one", write `"## Review bar\n\nLogic only.\n\n## Size\nOne change.\n"` instead of `"## Size\nOne change.\n"`.
  - Add test "design fails without a review bar and passes with one". On `root = worktree(twoChecks)` with `const d = join(root, "openspec/changes/c1/design.md")`:
    - For each of these three states, `designToBuild(root, "c1", fake({}))` gives `ok: false`, exactly one failure, and that failure includes `design.md` and `## Review bar`: `rmSync(d)`; `writeFileSync(d, "## Decisions\n\nUse a map.\n")`; `writeFileSync(d, "## Review bar\n## Decisions\n\nUse a map.\n")`.
    - `writeFileSync(d, "## review bar \nLogic only.\n")`, then the gate gives `{ ok: true, failures: [] }`.
    - `rmSync(d)`, then `designToBuild(root, "c1", fake({}), { reviewBar: false })` gives `ok: true`.
    - It fails before section 3 because the gate does not read `design.md`.
  - Add test "the fingerprint covers the review bar and nothing else in design.md". On `root = worktree(twoChecks)`:
    - Write `design.md` as `"## Review bar\n\nLogic only.\nRendering is not verified.\n\n## Decisions\n\nUse a map.\n"`. Take `fp = specFingerprint(root, "c1")`.
    - Write it as `"## Review bar\nLogic   only. Rendering\nis not verified.\n\n## Decisions\n\nUse a list.\n"`. Assert `specFingerprint(root, "c1") === fp`.
    - Write it as `"## Review bar\n\nLogic and rendering.\n\n## Decisions\n\nUse a list.\n"`. Assert the fingerprint differs from `fp`. Assert `buildToPr(root, "c1", fake(pushed), fp)` gives `ok: false` with a failure that matches `/specs changed after the design was approved/`.
    - Compute `expected = createHash("sha256").update(\`specs/a/spec.md\n${twoChecks.replace(/\s+/g, " ").trim()}\n\`).digest("hex")`. After `rmSync` of `design.md`, and again after writing it as `"## Decisions\n\nUse a map.\n"`, assert `specFingerprint(root, "c1") === expected`.
    - It fails before section 3 because the bar is not hashed.
- [ ] 1.2 `test/ask.test.ts`: add test "the approval summary shows the review bar between what changes and the acceptance criteria".
  - Use `change({...})` with `proposal.md` = `"## Why\n\nx\n\n## What Changes\n\n- Greets people.\n"`, `specs/a/spec.md` = `spec("Hello")` (the file's existing helper), and `design.md` = `"## Review bar\n\nLogic and state only. Rendering is not verified.\n\n## Decisions\n\nUse a map.\n"`.
  - Let `s = designSummary(dir, "c")`. Assert `s` includes `"**Review bar**\n\nLogic and state only. Rendering is not verified."`. Assert `s.indexOf("Greets people.") < s.indexOf("**Review bar**")` and `s.indexOf("**Review bar**") < s.indexOf("**Acceptance criteria**")`. Assert `s` does not include `"Use a map."`.
  - It fails before section 3 because the summary has no bar.
- [ ] 1.3 `test/lifecycle-amend.test.ts`: add test "an amendment that changes only the review bar shows its diff and records it".
  - `const h = await approved([scenario("Hello on arrival", "a guest arrives", "true")])`. The harness writes the default bar (task 2.1).
  - Assert `copyFp(h.root) === h.state()!.approvedSpec`.
  - `h.write("openspec/changes/greeting/design.md", "## Review bar\n\nLogic and rendering.\n")`. Call `const reply = await h.call("amend_contract", { reason: "The bar now covers rendering" })`.
  - Assert `reply` does not match `/nothing to amend/`. Let `card = h.asked.at(-1)!`. Assert `card.message` includes `"Review bar"`, has a line that starts with `-` and includes `Logic only.`, and has a line that starts with `+` and includes `Logic and rendering.`. Assert the outline of `card.options.tabs[0]` has a group whose title is `"Review bar"`.
  - Assert `h.state()!.approvedSpec === specFingerprint(h.root, "greeting")`, `copyFp(h.root) === h.state()!.approvedSpec`, and `h.state()!.stage === "review"`.
  - It fails before section 3 because the reply says there is nothing to amend.
- [ ] 1.4 `test/prompts.test.ts`:
  - Add a constant `BLOCKING_RULES`: the seven lines of task 4.1, joined with `"\n"`.
  - Add test "the reviewer, the lead and the designer state the same blocking rules". Assert that the reviewer's first pass (the text between `First pass` and `Second pass`, as the old weak-test test sliced it), `section(read("lead.md"), "Review")` and `section(read("designer.md"), "Review findings")` each include `BLOCKING_RULES`. Assert `reviewer.md` does not include `tests something weaker than the scenario` and `lead.md` does not include `its check does not prove it`.
  - Replace test "the reviewer judges each scenario's test and a weak test is blocking" with "the reviewer judges each check against the review bar". It asserts with `hasLines` that the first pass has the line of task 4.2.
  - Replace test "the reviewer says whether each blocking reproduction was run or reasoned" with "the reviewer names the blocking rule and the evidence of each blocking finding". It asserts with `hasLines` that `reviewer.md` has the line of task 4.3, and that it does not include `only reasoned from the code`.
  - Add test "the designer names the blocking rule of each accepted finding and refutes the rest". It asserts with `hasLines` that `section(read("designer.md"), "Review findings")` has the line of task 4.6.
  - In test "the designer instructions cover spikes, verified-by lines, check_gate build and reporting to the lead", add `hasLines(text, [<the line of task 4.5>])`.
  - Move `hasLines` above its first use if needed. Keep every other test as it is.

## 2. Fixtures

- [ ] 2.1 `test/support/harness.ts`: in `harness()`, just before the loop that writes `options.files`, write `openspec/changes/<options.state.change>/design.md` with the default review bar when `options.state?.change` is set. `options.files` can still override it.
- [ ] 2.2 `test/fixtures/approval-change/design.md`: put `## Review bar`, a blank line, `Greeting logic only. The card rendering is not verified.` and a blank line before the existing `## Decisions` section.
- [ ] 2.3 `test/lifecycle-monitor.test.ts`: where the test reads `proposal.md` before `git rm`, also read `openspec/changes/x/design.md`. Where it puts the archived `proposal.md`, also put the archived `design.md` with that text.

## 3. Code

- [ ] 3.1 `src/spec.ts`: add `export function reviewBar(changeDir: string): string | undefined`. Read `join(changeDir, "design.md")`; return `undefined` when it is missing. Split on `/\r?\n/`. Find the first line whose `trim().toLowerCase()` is `## review bar`; return `undefined` when there is none. Take the lines after it up to the next line that starts with `## `. Return them joined with `\n` and trimmed.
- [ ] 3.2 `src/gates.ts`:
  - `folderFingerprint(dir)`: after the spec loop, `const bar = reviewBar(dir)`. When `bar !== undefined`, `hash.update(\`design.md#review-bar\n${bar.replace(/\s+/g, " ").trim()}\n\`)`. Update its doc line to say it covers the delta specs and the review bar.
  - `designToBuild(root, change, exec, options: { reviewBar?: boolean } = {})`: when `options.reviewBar !== false` and `!reviewBar(dir)` (missing or empty), push `` `Change "${change}" has no review bar. Add a \`## Review bar\` section to design.md that says what the scenario checks prove and what they leave out.` ``.
  - `buildToPr` failure text: `"The change's specs changed after the design was approved (the review bar in design.md counts as part of them). Go back to design (set_stage design) and get the changed spec approved again."`
  - `monitorEntry` failure text: `"The change's specs differ from the ones the user approved (the review bar in design.md counts as part of them). Have the designer write the intended text, then call amend_contract."`
- [ ] 3.3 `src/design-changes.ts`:
  - Rename `readSpecTexts` to `readContractTexts(root, change)`. Its keys are paths relative to the change folder: `specs/<path under specs>` for each spec file, sorted, then `design.md` with the value `` `## Review bar\n\n${bar}\n` `` when `reviewBar(changeDir(root, change))` is not `undefined`.
  - `saveApprovedCopy`: default `texts` to `readContractTexts(root, change)`, and write each key at `join(next, change, key)`. Keep the `mkdirSync(join(next, change, "specs"), ...)` line.
  - `designChanges`: compute `before = reviewBar(approved) ?? ""` and `after = reviewBar(current) ?? ""`. When `!same(before, after)`, let `bar = diffBlock(before, after)`. Append `"**Review bar**"` and `bar` to `head` after `toMarkdown(compared)`, and append the group `{ title: "Review bar", markdown: bar, items: [] }` after the other groups.
- [ ] 3.4 `src/amend.ts` `snapshotApprovedCopy`: after the spec loop, when `join(approvedCopyDir(root, change), "design.md")` exists, copy it to `join(approvedCopyDir(snapshot, change), "design.md")`.
- [ ] 3.5 `src/ask.ts` `designSummary`: after the "What changes" part and before "Acceptance criteria", when `reviewBar(changeDir)` is not empty, push `` `**Review bar**\n\n${bar}` ``. Do not cut it.
- [ ] 3.6 `extensions/lifecycle.ts`:
  - Use `readContractTexts` everywhere `readSpecTexts` was used.
  - In `amend_contract`, call `designToBuild(snapshot, change, exec, { reviewBar: false })`.
  - Change `"The specs match the approved ones: nothing to amend."` to `"The specs and the review bar match the approved ones: nothing to amend."`.

## 4. Prompts

- [ ] 4.1 The shared blocking rules are exactly these seven lines:

```
- A finding is BLOCKING only if it is on lines this pull request changed and it meets one of these rules:
  1. A demonstrated defect: a failing test, or a run that reproduces it.
  2. A precise code argument that names a reachable trigger, the invariant it breaks and the material consequence. This covers defects such as races and data loss that a run cannot show.
  3. A check that misses a failure the review bar covers, shown by running the check against that failure. A Plan task has no review bar, so this rule does not apply there.
  4. A security problem.
  5. A rule from the repository's instructions that the change breaks. Name the rule.
- Everything else is a NOTE, including a mutation outside the review bar.
```

- [ ] 4.2 `prompts/reviewer.md`, first pass:
  - Replace the bullet that starts `- A finding is BLOCKING only if it is on lines this pull request changed and one of these is true:` with the seven lines of task 4.1.
  - Replace the bullet that starts `- Judge each scenario's "Verified by" check` with: `- Judge each scenario's "Verified by" check against the review bar in the change's \`design.md\`. The bar says what the checks prove and what they leave out. What they leave out is an accepted risk. A check gap is BLOCKING only under rule 3: you ran the check against a failure the bar covers, and it still passed.`
- [ ] 4.3 `prompts/reviewer.md`: replace the bullet `- Each BLOCKING finding says whether its reproduction was run (the command and its result) or only reasoned from the code.` with: `- Each BLOCKING finding names the rule it meets and gives its evidence: for rule 1 or 3, the command you ran and its result; for rule 2, the trigger, the invariant it breaks and the consequence.`
- [ ] 4.4 `prompts/lead.md`, Review section: replace the bullet that starts `- A finding is blocking only if it is on lines this pull request changed` with the seven lines of task 4.1, followed by the line `- For each NOTE, turn it into a backlog task and do not fix it here.`
- [ ] 4.5 `prompts/designer.md`:
  - In the bullet that contains `openspec new change`, change `` `tasks.md`, and `design.md` when there are technical decisions. `` to `` `tasks.md` and `design.md`. ``
  - Add right after that bullet: `- In a Spec task, \`design.md\` has a \`## Review bar\` section. It says what the scenario checks prove and what they leave out, for example: logic and state only, rendering and animation not verified. What they leave out is an accepted risk. The user approves the bar with the design, and review blocks on a check gap only inside the bar.`
- [ ] 4.6 `prompts/designer.md`, "Review findings" section:
  - Put the seven lines of task 4.1 right after the section's first paragraph.
  - Add right after the bullet that starts `- Refute a finding only with evidence:` the line: `- Accept a finding only when it meets one of the blocking rules. Name the rule in the finding's task in the fix plan and in your report. Refute a finding that meets no rule, such as a mutation outside the review bar. Give as the reason the rule it comes closest to and what it lacks.`

## 5. Verify

- [ ] 5.1 Run every scenario's `Verified by` command of this change. Each must pass.
- [ ] 5.2 Run `cd plugins/lifecycle && npm test`. Every test must pass.
- [ ] 5.3 Run `pnpm format:check`, `pnpm lint` and `pnpm typecheck` at the repository root, and fix what they report in the files you changed.
