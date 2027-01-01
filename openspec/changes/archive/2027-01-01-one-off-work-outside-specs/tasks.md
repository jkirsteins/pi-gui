## 0. Set up

- [x] 0.1 Run `git fetch origin jk && git merge origin/jk`. Never rebase. Commit this change folder with the first scenario that passes. Open a draft pull request with `--base jk` at the first push.
- [x] 0.2 Run `pnpm install` at the repository root if it has no `node_modules`.

All paths below are under `plugins/lifecycle/`. Write the tests of each section first and see them fail. The test names are in `## Scenario checks`.

## 1. The marker and the script gates

- [x] 1.1 `test/gates.test.ts`: add the three tests. Each uses a change folder with no `specs/`, a `.openspec.yaml` that has `skip_specs: true`, a `proposal.md` with or without `## No specs`, and a review bar.
- [x] 1.2 `src/spec.ts`: add `skipsSpecs(changeDir)`. It is true when `.openspec.yaml` has the line `skip_specs: true` at the left margin, with or without a comment after it. Add `noSpecsReason(changeDir)`. It reads `## No specs` of `proposal.md` the way `reviewBar` reads its section.
- [x] 1.3 `src/gates.ts`, `designToBuild`: when `skipsSpecs` is true, fail only when there is no reason. The failure asks for a `## No specs` section in `proposal.md`. Otherwise keep the failure for no scenarios.
- [x] 1.4 `src/gates.ts`, `buildToPr`: return the failure for no scenarios only when `skipsSpecs` is false. Change nothing in `monitorEntry`.

## 2. The approval card and amendments

- [x] 2.1 `test/ask.test.ts` and `test/lifecycle-amend.test.ts`: add one test each. The second approves a change without specs through `set_stage`, asserts the reason on the card, edits the review bar in review and amends.
- [x] 2.2 `src/design-changes.ts`, `snapshotChange`: copy `.openspec.yaml` too. Change its comment to match.
- [x] 2.3 `src/ask.ts`, `costSection`: for a change without specs, return "**Checks:** none. This change has no specs." with no expensive checks.
- [x] 2.4 `src/ask.ts`, `designSummary`: for a change without specs, add "**No specs**", a blank line and the reason right after the checks line, and leave out the acceptance criteria.

## 3. The checklists

- [x] 3.1 `test/gate-agent.test.ts`: add the two tests.
- [x] 3.2 `src/gate-agent.ts`, `contractItems`: add this text between the two that are there. `<scenarios>` is the argument. Do not change a word of 3.2 and 3.3: the eval tested these texts.

  ```text
  None of <scenarios>, and none of their requirements, describes one-off work instead of lasting product behaviour. It fails this item when it describes something that is done once and is then over, such as publishing a release, deploying, editing documentation or getting a person's confirmation. A rule that the product follows every time passes, also when the product itself handles releases, deployments or documents. Name the scenario in the reason.
  ```

- [x] 3.3 `src/gate-agent.ts`, `design` list: replace "Everything the proposal says will change is covered by at least one scenario." with:

  ```text
  Every change to product behaviour that the proposal, design.md or tasks.md describes is covered by at least one scenario. Product behaviour is what a user or another system can observe when the product runs. This holds also when the proposal says that the change has no specs: the stated reason does not excuse a behaviour change. Work that changes no product behaviour, such as a release, a deployment, a documentation edit, a refactor or a one-time confirmation, needs no scenario and passes this item.
  ```

## 4. The instructions

- [x] 4.1 `test/prompts.test.ts`: add the test. It reads all five prompt files of this section.
- [x] 4.2 `prompts/always.md`, end of rule 1, add: "One-off work is done once and changes no product behaviour, for example a release or a documentation edit. It is a task in the change's `tasks.md`, never a requirement or a scenario."
- [x] 4.3 `prompts/designer.md`, after the line on a side remark of the user, add:

  ```text
  - One-off work becomes a task in `tasks.md` too. Name the command that proves it, when one exists. Every change to product behaviour still needs a scenario, also when it is small or a side effect of one-off work.
  - When the whole change is one-off work, write no delta specs. Put `skip_specs: true` in the change's `.openspec.yaml`, and say why there are no specs in a `## No specs` section of `proposal.md`. The user sees that reason on the approval card. The review bar then says that the change has no scenario checks.
  ```

- [x] 4.4 `prompts/implementer.md`, before the line that starts "- Keep working until every scenario", add:

  ```text
  - Do the tasks in `tasks.md` that have no scenario too. When a task names a command that proves it, run that command. Report the result of each of these tasks to the lead. When the change has no specs, commit its folder with the first task.
  ```

- [x] 4.5 `prompts/lead.md`, Design section, after the line that starts "- Then tell the user in the thread what they are about to approve", add:

  ```text
  - When the change has no specs, tell the user so and give the reason before that call.
  ```

- [x] 4.6 `prompts/reviewer.md`, line 3: "Done" is "the scenarios, the tasks without a scenario and the baseline checks".

## 5. The eval

This section is one-off work with no scenario.

- [x] 5.1 Move `eval/spec-skip.live.mjs` and `eval/spec-skip/` of this change folder to `test/live/` with `git mv`. No `eval/` folder stays behind.
- [x] 5.2 When sections 1 to 4 are done, run `node plugins/lifecycle/test/live/spec-skip.live.mjs`. It takes about 3 minutes and exits 0 when every case meets the bar. Report the table to the lead. If a case misses the bar, report it and stop. Do not change the bar, the cases or the checklist.

## 6. Finish

- [x] 6.1 Run `pnpm test` in `plugins/lifecycle`, then `pnpm check` at the repository root. Fix what this change broke.
- [x] 6.2 Only when the lead says so: run `openspec archive one-off-work-outside-specs -y`, commit and push.

## Scenario checks

### design-gate

#### The change must validate

- Validation failure is reported: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design fails when openspec validation fails, and says why"`
  (about 3 s)
- Missing or empty change: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design fails when the change does not exist or has no scenarios"`
  (about 3 s)
- A change without specs that says why: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design passes for a change marked as having no specs that says why"`
  (about 3 s)
- A change without specs that does not say why: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "design fails for a change marked as having no specs that does not say why"`
  (about 3 s)

#### The approval request says that a change has no specs

- Approving a change without specs: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "the approval summary says that a change has no specs and why"`
  (about 3 s)

#### The design check keeps specs to product behaviour

- One-off work written as a scenario: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gate-agent.test.ts "both checklists keep one-off work out of the scenarios"`
  (about 3 s)
- A behaviour change without a scenario: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gate-agent.test.ts "the design checklist asks for a scenario for every behaviour change, also without specs"`
  (about 3 s)

### build-gate

#### The build gate needs something to check

- Missing or empty change: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "build fails when the change folder is missing or has no scenarios"`
  (about 3 s)
- A change without specs leaves build: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gates.test.ts "build passes for a pushed change marked as having no specs"`
  (about 3 s)

### contract-amendments

#### The amendment check keeps one-off work out of specs

- One-off work added in review: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/gate-agent.test.ts "both checklists keep one-off work out of the scenarios"`
  (about 3 s)

#### A change without specs can be amended

- The review bar of a change without specs changes in review: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-amend.test.ts "a change without specs is approved with its reason and can amend its review bar"`
  (about 3 s)

### role-instructions

#### The instructions make one-off work a task

- One-off work in the instructions: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "one-off work is a task and not a scenario in the prompts"`
  (about 3 s)

## Review fix round 1

Both findings are accepted. No scenario and no check command changes. Write each test first and see it fail. All paths are under `plugins/lifecycle/`.

- [x] R1.1 The copy of a change lacks the project's own OpenSpec schemas. Accepted under rule 1: the run reproduces it. `amend_contract` runs `openspec validate` in the copy that `snapshotChange` makes. OpenSpec ignores `skip_specs` there when `.openspec.yaml` names a schema from the project's `openspec/schemas/`, because the copy does not hold that folder. A change with specs is not affected: with such a schema it validates in the copy with and without `.openspec.yaml`.
  - Test, in `test/design-changes.test.ts`. Add `readFileSync` and `rmSync` to the `node:fs` import, and `snapshotChange` to the import from `../src/design-changes.ts`. Add this test at the end. Before the fix it fails with `ENOENT` for `schema.yaml`.

    ```ts
    test("the copy of a change holds the project's own OpenSpec schemas", () => {
      const root = tmp();
      put(join(changeDir(root, "c1"), ".openspec.yaml"), "schema: company\nskip_specs: true\n");
      put(join(root, "openspec/schemas/company/schema.yaml"), "name: company\n");
      put(join(root, "openspec/schemas/company/templates/proposal.md"), "## Why\n");
      const copy = snapshotChange(root, "c1");
      try {
        for (const file of ["schema.yaml", "templates/proposal.md"])
          assert.equal(
            readFileSync(join(copy, "openspec/schemas/company", file), "utf8"),
            readFileSync(join(root, "openspec/schemas/company", file), "utf8"),
          );
      } finally {
        rmSync(copy, { recursive: true, force: true });
      }
    });
    ```

  - Fix, in `src/design-changes.ts`, `snapshotChange`. Add `cpSync` to the `node:fs` import. Put this between `mkdirSync(into, { recursive: true });` and `return snapshot;`:

    ```ts
    // OpenSpec ignores `skip_specs` when it cannot find the schema that `.openspec.yaml` names.
    const schemas = join(root, "openspec/schemas");
    if (existsSync(schemas))
      cpSync(schemas, join(snapshot, "openspec/schemas"), { recursive: true, dereference: true });
    ```

  - Replace the comment above `snapshotChange` with:

    ```ts
    /**
     * Copies every `.md` file of the change, its `.openspec.yaml` and the project's OpenSpec schemas,
     * read through any link, into a temp folder laid out like a checkout, so the design check, the card
     * and the saved copy all read one version of it.
     */
    ```

- [x] R1.2 A `## No specs` section that holds only a horizontal rule counts as a reason. Accepted under rule 1: the run reproduces it, and it breaks the scenario "A change without specs that does not say why".
  - Test, in `test/gates.test.ts`: replace the body of "design fails for a change marked as having no specs that does not say why" with the code below. Before the fix it fails for the second proposal, because the gate passes.

    ```ts
    for (const proposal of ["## Why\n\nDocs.\n", "## No specs\n\n---\n\n## Impact\n\nDocs.\n"]) {
      const r = await designToBuild(noSpecs(proposal), "c1", fake({}));
      assert.equal(r.ok, false, proposal);
      assert.equal(r.failures.length, 1);
      assert.match(r.failures[0]!, /## No specs.*proposal\.md/);
    }
    ```

  - Fix, in `src/spec.ts`: replace `noSpecsReason` and its comment with the code below. Do not change `reviewBar` or `trimmedText`.

    ```ts
    /** The text under proposal.md's `## No specs` heading. Undefined when it has no letter or digit. */
    export function noSpecsReason(changeDir: string): string | undefined {
      const text = trimmedText(sectionLines(join(changeDir, "proposal.md"), "no specs"));
      return text && /[\p{L}\p{N}]/u.test(text) ? text : undefined;
    }
    ```

- [x] R1.3 Run `pnpm test` in `plugins/lifecycle` and `pnpm check` at the repository root. Commit this section of `tasks.md` with the first fix, and push. Do not run the eval again: the checklist text does not change.
