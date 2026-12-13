## 0. Set up

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes.
- [x] 0.2 Run `pnpm install` at the repository root. The worktree has no `node_modules`.

All paths below are under `plugins/lifecycle/` unless they start with `openspec/`.

## 1. Tests first (each new test fails before sections 3 and 4)

The default review bar used by the fixtures is the text `## Review bar\n\nLogic only.\n`.

- [x] 1.1 `test/gates.test.ts`:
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
- [x] 1.2 `test/ask.test.ts`: add test "the approval summary shows the review bar between what changes and the acceptance criteria".
  - Use `change({...})` with `proposal.md` = `"## Why\n\nx\n\n## What Changes\n\n- Greets people.\n"`, `specs/a/spec.md` = `spec("Hello")` (the file's existing helper), and `design.md` = `"## Review bar\n\nLogic and state only. Rendering is not verified.\n\n## Decisions\n\nUse a map.\n"`.
  - Let `s = designSummary(dir, "c")`. Assert `s` includes `"**Review bar**\n\nLogic and state only. Rendering is not verified."`. Assert `s.indexOf("Greets people.") < s.indexOf("**Review bar**")` and `s.indexOf("**Review bar**") < s.indexOf("**Acceptance criteria**")`. Assert `s` does not include `"Use a map."`.
  - It fails before section 3 because the summary has no bar.
- [x] 1.3 `test/lifecycle-amend.test.ts`: add test "an amendment that changes only the review bar shows its diff and records it".
  - `const h = await approved([scenario("Hello on arrival", "a guest arrives", "true")])`. The harness writes the default bar (task 2.1).
  - Assert `copyFp(h.root) === h.state()!.approvedSpec`.
  - `h.write("openspec/changes/greeting/design.md", "## Review bar\n\nLogic and rendering.\n")`. Call `const reply = await h.call("amend_contract", { reason: "The bar now covers rendering" })`.
  - Assert `reply` does not match `/nothing to amend/`. Let `card = h.asked.at(-1)!`. Assert `card.message` includes `"Review bar"`, has a line that starts with `-` and includes `Logic only.`, and has a line that starts with `+` and includes `Logic and rendering.`. Assert the outline of `card.options.tabs[0]` has a group whose title is `"Review bar"`.
  - Assert `h.state()!.approvedSpec === specFingerprint(h.root, "greeting")`, `copyFp(h.root) === h.state()!.approvedSpec`, and `h.state()!.stage === "review"`.
  - It fails before section 3 because the reply says there is nothing to amend.
- [x] 1.4 `test/prompts.test.ts`:
  - Add a constant `BLOCKING_RULES`: the seven lines of task 4.1, joined with `"\n"`.
  - Add test "the reviewer, the lead and the designer state the same blocking rules". Assert that the reviewer's first pass (the text between `First pass` and `Second pass`, as the old weak-test test sliced it), `section(read("lead.md"), "Review")` and `section(read("designer.md"), "Review findings")` each include `BLOCKING_RULES`. Assert `reviewer.md` does not include `tests something weaker than the scenario` and `lead.md` does not include `its check does not prove it`.
  - Replace test "the reviewer judges each scenario's test and a weak test is blocking" with "the reviewer judges each check against the review bar". It asserts with `hasLines` that the first pass has the line of task 4.2.
  - Replace test "the reviewer says whether each blocking reproduction was run or reasoned" with "the reviewer names the blocking rule and the evidence of each blocking finding". It asserts with `hasLines` that `reviewer.md` has the line of task 4.3, and that it does not include `only reasoned from the code`.
  - Add test "the designer names the blocking rule of each accepted finding and refutes the rest". It asserts with `hasLines` that `section(read("designer.md"), "Review findings")` has the line of task 4.6.
  - In test "the designer instructions cover spikes, verified-by lines, check_gate build and reporting to the lead", add `hasLines(text, [<the line of task 4.5>])`.
  - Move `hasLines` above its first use if needed. Keep every other test as it is.

## 2. Fixtures

- [x] 2.1 `test/support/harness.ts`: in `harness()`, just before the loop that writes `options.files`, write `openspec/changes/<options.state.change>/design.md` with the default review bar when `options.state?.change` is set. `options.files` can still override it.
- [x] 2.2 `test/fixtures/approval-change/design.md`: put `## Review bar`, a blank line, `Greeting logic only. The card rendering is not verified.` and a blank line before the existing `## Decisions` section.
- [x] 2.3 `test/lifecycle-monitor.test.ts`: where the test reads `proposal.md` before `git rm`, also read `openspec/changes/x/design.md`. Where it puts the archived `proposal.md`, also put the archived `design.md` with that text.

## 3. Code

- [x] 3.1 `src/spec.ts`: add `export function reviewBar(changeDir: string): string | undefined`. Read `join(changeDir, "design.md")`; return `undefined` when it is missing. Split on `/\r?\n/`. Find the first line whose `trim().toLowerCase()` is `## review bar`; return `undefined` when there is none. Take the lines after it up to the next line that starts with `## `. Return them joined with `\n` and trimmed.
- [x] 3.2 `src/gates.ts`:
  - `folderFingerprint(dir)`: after the spec loop, `const bar = reviewBar(dir)`. When `bar !== undefined`, `hash.update(\`design.md#review-bar\n${bar.replace(/\s+/g, " ").trim()}\n\`)`. Update its doc line to say it covers the delta specs and the review bar.
  - `designToBuild(root, change, exec, options: { reviewBar?: boolean } = {})`: when `options.reviewBar !== false` and `!reviewBar(dir)` (missing or empty), push `` `Change "${change}" has no review bar. Add a \`## Review bar\` section to design.md that says what the scenario checks prove and what they leave out.` ``.
  - `buildToPr` failure text: `"The change's specs changed after the design was approved (the review bar in design.md counts as part of them). Go back to design (set_stage design) and get the changed spec approved again."`
  - `monitorEntry` failure text: `"The change's specs differ from the ones the user approved (the review bar in design.md counts as part of them). Have the designer write the intended text, then call amend_contract."`
- [x] 3.3 `src/design-changes.ts`:
  - Rename `readSpecTexts` to `readContractTexts(root, change)`. Its keys are paths relative to the change folder: `specs/<path under specs>` for each spec file, sorted, then `design.md` with the value `` `## Review bar\n\n${bar}\n` `` when `reviewBar(changeDir(root, change))` is not `undefined`.
  - `saveApprovedCopy`: default `texts` to `readContractTexts(root, change)`, and write each key at `join(next, change, key)`. Keep the `mkdirSync(join(next, change, "specs"), ...)` line.
  - `designChanges`: compute `before = reviewBar(approved) ?? ""` and `after = reviewBar(current) ?? ""`. When `!same(before, after)`, let `bar = diffBlock(before, after)`. Append `"**Review bar**"` and `bar` to `head` after `toMarkdown(compared)`, and append the group `{ title: "Review bar", markdown: bar, items: [] }` after the other groups.
- [x] 3.4 `src/amend.ts` `snapshotApprovedCopy`: after the spec loop, when `join(approvedCopyDir(root, change), "design.md")` exists, copy it to `join(approvedCopyDir(snapshot, change), "design.md")`.
- [x] 3.5 `src/ask.ts` `designSummary`: after the "What changes" part and before "Acceptance criteria", when `reviewBar(changeDir)` is not empty, push `` `**Review bar**\n\n${bar}` ``. Do not cut it.
- [x] 3.6 `extensions/lifecycle.ts`:
  - Use `readContractTexts` everywhere `readSpecTexts` was used.
  - In `amend_contract`, call `designToBuild(snapshot, change, exec, { reviewBar: false })`.
  - Change `"The specs match the approved ones: nothing to amend."` to `"The specs and the review bar match the approved ones: nothing to amend."`.

## 4. Prompts

- [x] 4.1 The shared blocking rules are exactly these seven lines:

```
- A finding is BLOCKING only if it is on lines this pull request changed and it meets one of these rules:
  1. A demonstrated defect: a failing test, or a run that reproduces it.
  2. A precise code argument that names a reachable trigger, the invariant it breaks and the material consequence. This covers defects such as races and data loss that a run cannot show.
  3. A check that misses a failure the review bar covers, shown by running the check against that failure. A Plan task has no review bar, so this rule does not apply there.
  4. A security problem.
  5. A rule from the repository's instructions that the change breaks. Name the rule.
- Everything else is a NOTE, including a mutation outside the review bar.
```

- [x] 4.2 `prompts/reviewer.md`, first pass:
  - Replace the bullet that starts `- A finding is BLOCKING only if it is on lines this pull request changed and one of these is true:` with the seven lines of task 4.1.
  - Replace the bullet that starts `- Judge each scenario's "Verified by" check` with: `- Judge each scenario's "Verified by" check against the review bar in the change's \`design.md\`. The bar says what the checks prove and what they leave out. What they leave out is an accepted risk. A check gap is BLOCKING only under rule 3: you ran the check against a failure the bar covers, and it still passed.`
- [x] 4.3 `prompts/reviewer.md`: replace the bullet `- Each BLOCKING finding says whether its reproduction was run (the command and its result) or only reasoned from the code.` with: `- Each BLOCKING finding names the rule it meets and gives its evidence: for rule 1 or 3, the command you ran and its result; for rule 2, the trigger, the invariant it breaks and the consequence.`
- [x] 4.4 `prompts/lead.md`, Review section: replace the bullet that starts `- A finding is blocking only if it is on lines this pull request changed` with the seven lines of task 4.1, followed by the line `- For each NOTE, turn it into a backlog task and do not fix it here.`
- [x] 4.5 `prompts/designer.md`:
  - In the bullet that contains `openspec new change`, change `` `tasks.md`, and `design.md` when there are technical decisions. `` to `` `tasks.md` and `design.md`. ``
  - Add right after that bullet: `- In a Spec task, \`design.md\` has a \`## Review bar\` section. It says what the scenario checks prove and what they leave out, for example: logic and state only, rendering and animation not verified. What they leave out is an accepted risk. The user approves the bar with the design, and review blocks on a check gap only inside the bar.`
- [x] 4.6 `prompts/designer.md`, "Review findings" section:
  - Put the seven lines of task 4.1 right after the section's first paragraph.
  - Add right after the bullet that starts `- Refute a finding only with evidence:` the line: `- Accept a finding only when it meets one of the blocking rules. Name the rule in the finding's task in the fix plan and in your report. Refute a finding that meets no rule, such as a mutation outside the review bar. Give as the reason the rule it comes closest to and what it lacks.`

## 5. Verify

- [x] 5.1 Run every scenario's `Verified by` command of this change. Each must pass.
- [x] 5.2 Run `cd plugins/lifecycle && npm test`. Every test must pass.
- [x] 5.3 Run `pnpm format:check`, `pnpm lint` and `pnpm typecheck` at the repository root, and fix what they report in the files you changed.

## Review fix round 1

All paths are under `plugins/lifecycle/`. Write the tests first, and see each new assertion fail on the current code before you change `src/spec.ts`. No scenario text and no `Verified by` command changes, so this is not a contract change.

- [x] R1.1 Finding 1 (fenced or indented headings, and the approved copy), rule 1: a run reproduced it. Replace `reviewBar` in `src/spec.ts`, including its doc comment, with exactly this code. It keeps the name and the signature `reviewBar(changeDir: string): string | undefined`:

```ts
const HEADING_2 = /^ {0,3}##(?:[ \t]+(.*?))?[ \t]*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;

/**
 * The text under design.md's `## Review bar` heading up to the next level-2 heading, without its
 * leading and trailing blank lines. Lines inside code fences or indented code are never headings.
 * Undefined when the file, the heading or any text under it is missing.
 */
export function reviewBar(changeDir: string): string | undefined {
  const path = join(changeDir, "design.md");
  if (!existsSync(path)) return undefined;
  let fence: string | undefined;
  let body: string[] | undefined;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const marker = FENCE.exec(line);
    const heading = fence === undefined && !marker ? HEADING_2.exec(line) : null;
    if (fence === undefined) {
      if (marker) fence = marker[1];
    } else if (
      marker &&
      marker[1]![0] === fence[0] &&
      marker[1]!.length >= fence.length &&
      !marker[2]!.trim()
    ) {
      fence = undefined;
    }
    if (heading) {
      if (body) break;
      if ((heading[1] ?? "").trim().toLowerCase() === "review bar") {
        body = [];
        continue;
      }
    }
    body?.push(line);
  }
  if (!body) return undefined;
  while (body.length > 0 && !body[0]!.trim()) body.shift();
  while (body.length > 0 && !body[body.length - 1]!.trim()) body.pop();
  return body.length > 0 ? body.join("\n") : undefined;
}
```

  Change nothing else in `src/`. `readContractTexts`, `folderFingerprint`, `designToBuild`, `designSummary` and `designChanges` already call `reviewBar` and need no edit.

  Tests in `test/gates.test.ts`. Add `saveApprovedCopy` and `approvedCopyDir` to the imports from `../src/design-changes.ts`, and `folderFingerprint` to the imports from `../src/gates.ts` if they are missing.
  - In "design fails without a review bar and passes with one", add a fourth state to the `for` list: ``"## Decisions\n\nExample:\n\n```md\n## Review bar\n\nLogic only.\n```\n"``. The loop's assertions apply to it unchanged. It fails today because the fenced line counts as the heading, so the gate passes.
  - In "the fingerprint covers the review bar and nothing else in design.md", append at the end:
    1. Write `design.md` as `"## Review bar\n\nLogic only.\n\n  ## Decisions\n\nUse a map.\n"` and take `indented = specFingerprint(root, "c1")`. Write it as `"## Review bar\n\nLogic only.\n\n  ## Decisions\n\nUse a list.\n"` and assert `specFingerprint(root, "c1") === indented`. It fails today because `  ## Decisions` does not end the bar.
    2. Write `design.md` as `"## Review bar\n    ## Literal sample\n    x\n\nLogic only.\n"`. Call `saveApprovedCopy(root, "c1")`. Assert `folderFingerprint(approvedCopyDir(root, "c1")) === specFingerprint(root, "c1")`. It fails today because the trimmed bar starts with `## Literal sample`, which ends the bar when the copy is read back.

- [x] R1.2 Finding 2 (a blank bar is hashed as present), rule 1: a run reproduced it. R1.1's `reviewBar` returns `undefined` for a blank bar, so the gate, the fingerprint, the cards and the approved copy all treat a blank bar as no bar. There is no further code change.
  - Test in `test/gates.test.ts`, "the fingerprint covers the review bar and nothing else in design.md": after the two steps of R1.1, write `design.md` as `"## Review bar\n\n## Decisions\n\nUse a map.\n"` and assert `specFingerprint(root, "c1") === expected`. `expected` is the existing no-bar hash in that test. It fails today because the blank bar adds `design.md#review-bar` to the hash.

- [x] R1.3 Finding 3 (the summary check passes when What Changes is missing), rule 3: the reviewer ran the check against a summary with no What Changes, and it passed. In `test/ask.test.ts`, "the approval summary shows the review bar between what changes and the acceptance criteria", replace the two `indexOf` assertions with:

```ts
const what = s.indexOf("**What changes**\n\n- Greets people.");
const bar = s.indexOf("**Review bar**");
const criteria = s.indexOf("**Acceptance criteria**");
assert.ok(what !== -1, "the summary has no What changes text");
assert.ok(what < bar && bar < criteria);
```

  The code is correct, so this test passes before and after. It now fails for a summary without the What changes text, where `indexOf` returns -1.

- [x] R1.4 Commit the edit to Decision 1 in `openspec/changes/review-bar-blocking-rules/design.md` together with these fixes. It describes the heading rule and says that a blank bar counts as no bar. It is outside the review bar section, so the approved fingerprint does not change.
- [x] R1.5 Run each `Verified by` command of the change, then `cd plugins/lifecycle && npm test`, then `pnpm format:check`, `pnpm lint` and `pnpm typecheck`. Push.

Refuted: none.
