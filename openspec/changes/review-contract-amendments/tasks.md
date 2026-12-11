# Tasks

Read `design.md` first. Decision numbers below refer to it. Run `pnpm install` once in the worktree, so `bundle.test.ts` and `pnpm check` can run.

All scenario commands have the form `node plugins/lifecycle/bin/check.mjs <test file> "<test name>"`. Name each test exactly as in its scenario's `Verified by` line.

## 0. Start from TASK-297

- [ ] 0.1 Bring this branch up to date with `jk`, which already contains TASK-297 (`rework-approval-delta`): `git fetch origin`, then `git merge origin/jk`. Do not rebase. Resolve any conflict by keeping both sides' intent, then push.
- [ ] 0.2 Check the assumptions in design.md, "Builds on TASK-297":
  - `plugins/lifecycle/src/design-changes.ts` exports `approvedCopyDir`, `saveApprovedCopy`, `readSpecTexts`, `snapshotChange`, `restoreApprovedCopy`, `specChanges` and `designChanges`;
  - `saveApprovedCopy` takes an optional third parameter `texts: Map<string, string>`. It writes `.pi/task/approved-next/`, moves the old `.pi/task/approved/` to `.pi/task/approved-prev/`, and renames `approved-next/` to `approved/`;
  - `snapshotChange(root, change)` returns a folder `snapshot` where `changeDir(snapshot, change)` holds the change's `.md` files;
  - `designChanges` takes an optional fourth parameter `current`;
  - in `setStage()` in `extensions/lifecycle.ts`, the call to `saveApprovedCopy` comes before `writeState`, `writeState` is in a `try`/`catch` that calls `restoreApprovedCopy`, and a local helper `sameTexts(a, b)` exists;
  - `designChanges(...).tab.markdown` does not contain `designSummary`;
  - `lead.md` has the Review bullet that starts "- If the designer reports that a fix changes what a scenario says";
  - `prompts.test.ts` has the test "the lead gives a reason when it takes an approved spec back to design".

  If any export above is missing, or has another signature, stop and report it to the lead. Do not write a replacement. The only exception is `sameTexts`, which is local to `lifecycle.ts`: if it is missing, add the same helper next to `amend_contract` (it compares `JSON.stringify([...a])` with `JSON.stringify([...b])`), and do not stop for that alone.

  Run `node --test plugins/lifecycle/test/design-changes.test.ts plugins/lifecycle/test/lifecycle-rework.test.ts`. If an assumption does not hold, stop and report it to the lead before writing any code.

## 1. Tests first

- [ ] 1.1 Create `plugins/lifecycle/test/lifecycle-amend.test.ts` with the five tests of `specs/contract-amendments/spec.md`. Use `harness()` from `test/support/harness.ts`. Set up each Spec test like this:
  - `files` writes `openspec/changes/greeting/specs/greeting/spec.md` with one `## ADDED Requirements` section, one requirement "Greet", and the scenarios the test needs, and `openspec/changes/greeting/proposal.md` with a "What Changes" section. Use scenario names that appear nowhere else, such as "Hello on arrival", "Goodbye on leaving", "Nod on entry" and "Wave on return".
  - `state` is `{ stage: "design", taskName: "Greeting", change: "greeting" }`. `confirm` answers from a queue whose first answer is `true` (the design approval).
  - Call `set_stage` with `{ stage: "build" }`, then `writeState(h.root, { ...h.state()!, stage: "review" })`.
  - Edit the spec with `writeFileSync`, then call `amend_contract` with `{ reason: "<text>" }`.
  - Compare the approved fingerprint with `specFingerprint(h.root, "greeting")`. Read the cards from `h.asked` and the gate prompts from `h.prompts`. The `gate` option answers the design check (its prompt contains "for the design of one change") with `PASS`.
- [ ] 1.2 Test-specific setup:
  - "an amendment runs only the checks of added and changed scenarios and asks with the changes": approved scenarios "Hello on arrival" (`true`), "Goodbye on leaving" (`true`) and "Nod on entry" (`exit 1`). Change only the first one's `Verified by` command to `test -f reworded`, delete "Goodbye on leaving", keep "Nod on entry", and add "Wave on return" checked by `test -f added`.
    - Before the calls, store `folderFingerprint(approvedCopyDir(h.root, "greeting"))`, to prove the copy is unchanged after the refusal and the decline. Also store `expected = designChanges(h.root, "greeting", reason)!.tab`.
    - Make the first `amend_contract` call before `reworded` and `added` exist. Assert that the reply contains `test -f reworded` and `test -f added`, and that `h.asked.length` did not grow.
    - Then create both files and commit every file (`git add -A`, `git commit`) before the next two calls (`confirm` queue `[true, false, true]`).
    - For both cards, assert: the title is "Approve design: Greeting (changed since approval)"; `options.tabs` deep-equals `[expected]`; the message equals `expected.markdown`; and the message has the contents the scenario names.
    - Assert that `h.openspecCalls()` gained a line `validate greeting --strict` in each call.
    - Prove that `exit 1` never ran: no reply contains "Nod on entry", and the confirmed call sets the approved fingerprint (it would be refused if `exit 1` ran).
    - After the confirm, compare `folderFingerprint(approvedCopyDir(h.root, "greeting"))` with the new approved fingerprint. Read `.pi/task/checks.json`: it has entries `{ command: "test -f reworded", exitCode: 0, tree: <git rev-parse HEAD^{tree}> }` and the same for `test -f added`, and no entry with the command `exit 1`.
  - "a spec edited while the amendment card is open is not approved": reword one scenario. The `confirm` answer for the amendment card first replaces a word in the spec file, then returns `true`.
  - "a failed amendment check shows no card and gives the lead its findings": add a scenario "Wave on return" checked by `test -f added`, with no `added` file. The `gate` option answers prompts that contain "for the amendment of one change" with `{"pass":false,"failures":[{"item":"4","reason":"The scenario is outside the proposal"}]}`. Assert: the reply contains that reason; `h.asked.length` is 1 (only the design approval); `.pi/task/checks.json` has no entry for `test -f added`; `h.state()` deep-equals the state before the call. The last prompt in `h.prompts` contains a line of `proposal.md`, "Hello on arrival", "Wave on return", "serves something proposal.md says will change" and "with a weaker check".
  - "an amendment is refused for another role, another stage, or a missing or edited approved copy": for the designer call, use a second `harness({ role: "designer", ... })` with state `{ stage: "review", taskName: "Greeting", change: "greeting", approvedSpec: "x" }`. For the lead: set the stage to pr; then back to review with `approvedCopyDir(h.root, "greeting")` deleted (copy it to a temp folder first); then restore the copy and change one word in its `specs/greeting/spec.md`. The last two replies contain "set_stage", "design" and "reason". Compare `h.state()` before and after each call, and the lengths of `h.asked` and `h.prompts`.
  - "a Plan task amendment shows only the plan diff": `state` `{ stage: "design", taskName: "Fix flaky tests", kind: "plan" }`, `plan: goodPlan()`, `confirm` queue `[true, false, true]`. Replace "Parallelise the slow files." with "Split the slow files into shards." and append `"\n## Review fix round 1\n\n- [ ] RF1.1 Fix the retry.\n"`. Assert that the messages of `h.asked[1]` and `h.asked[2]` contain "-Parallelise the slow files." and "+Split the slow files into shards.", and contain neither "The unit suite takes too long." nor "Review fix round".
- [ ] 1.3 Create `plugins/lifecycle/test/lifecycle-monitor.test.ts` with the test "set_stage monitor refuses specs that differ from the approved ones, also after archiving". It goes through the real `set_stage`, so it fails when `scriptGate` does not pass the change and its approved fingerprint to `monitorEntry`.
  - In `plugins/lifecycle/test/support/harness.ts`, add the option `ready?: boolean` to `Options`. When it is true, the fake `gh` prints `"isDraft":false` instead of `"isDraft":true`. Nothing else in the harness changes.
  - Use `harness({ pushed: true, ready: true, state: { stage: "design", taskName: "Monitor", change: "x" }, files })`. `files` writes `openspec/changes/x/proposal.md` and `openspec/changes/x/specs/a/spec.md` with one requirement and one scenario whose check is `true`. The `gate` option answers with `PASS`, and `confirm` returns true.
  - Call `set_stage` with `{ stage: "build" }` to approve. Then `writeState(h.root, { ...h.state()!, stage: "review" })`, and write `.pi/task/review-log.md` with `- [x] BLOCKING: done`. Commit every file (`git add -A`, `git commit`) and `git push`.
  - First call: replace one word in the scenario's THEN line, commit and push, then call `set_stage` with `{ stage: "monitor" }`. Assert the reply contains `amend_contract` and `h.state()!.stage` is "review".
  - Second call: restore the word, then `git rm -r -q openspec/changes/x`, commit and push, then call `set_stage` with `{ stage: "monitor" }`. Assert the reply contains "was not found" and the stage is "review".
  - Between the first and the second call, also restore the word, then add `openspec/changes/x/specs/legacy/spec.md` holding only `## REMOVED Requirements`, `### Requirement: Legacy` and `**Reason**: old.`, commit and push, and call `set_stage` with `{ stage: "monitor" }`. Assert the reply contains `amend_contract` and the stage is "review". Then remove that file, commit and push. This step fails until `folderFingerprint` hashes every spec file (task 2.2).
  - Third call: write the approved spec and the proposal back under `openspec/changes/archive/2026-01-01-x/`, commit and push, then call `set_stage` with `{ stage: "monitor" }`. Assert the stage is "monitor".
- [ ] 1.4 In `plugins/lifecycle/test/gates.test.ts`, add a helper `gitTask()` for the ledger tests. It returns `{ root, exec, runs, commit }`:
  - `root` is a git repository with a bare remote (`git init --bare` in a temp folder, `git remote add origin`), one commit of `src/a.ts` with the text `ok`, pushed with `git push -u origin HEAD`. It calls `keepOutOfGit(root)` and writes `.pi/task/review-log.md` with `- [x] BLOCKING: done`.
  - `exec` runs `nodeExec` for every command except `gh`. For `gh` it answers `{"number":7,"state":"OPEN","isDraft":<draft>}`, where `draft` is a variable the test sets (true until the test marks the pull request ready).
  - `runs` lists the command of every `bash` call made through `exec`.
  - `commit(message)` runs `git add -A`, `git commit` and `git push`.
- [ ] 1.5 With `gitTask()`, add these tests to `gates.test.ts`, named as in the scenarios:
  - "a check that passed on the same tree is not run again by the pr or monitor gate" (`specs/build-gate`): commit change `x` with one scenario checked by `grep -q ok src/a.ts`; `buildToPr` twice; set `draft = false`; `monitorEntry(root, exec, { change: "x" })`; `git mv openspec/changes/x openspec/changes/archive/2026-01-01-x`, `commit`, `monitorEntry` again. Assert `runs` has exactly one entry and every gate is `ok`.
  - "check runs are recorded with their tree only when the worktree is clean" (`specs/build-gate`): call `runChecks` directly with scenarios built from a spec with the checks `true` and `exit 3`, then the three steps of the scenario. Read the ledger with `readLedger(root)`.
  - "monitor runs every check again after the code changed" (`specs/review-gate`): change `x` with three scenarios, two checked by `grep -q ok src/a.ts` and one by `test -f src/a.ts`. After `buildToPr`, clear `runs`, write `ok again` to `src/a.ts`, `commit`, set `draft = false`, run `monitorEntry`. Assert `runs` is exactly the two commands, once each, the gate is `ok`, and the ledger has passing entries for both with the new `HEAD^{tree}`.
  - "monitor refuses when an unchanged scenario's check now fails" (`specs/review-gate`): as the scenario says. Assert the failures contain "still holds" and `grep -q ok src/a.ts`.
- [ ] 1.6 In `plugins/lifecycle/test/guard.test.ts`:
  - Rename "after approval the designer may not edit the change's specs but may write a fix plan" to "after approval the designer may edit the change's specs only in review, and may always write a fix plan". Change `frozen` to `!["discuss", "design", "review"].includes(stage)`. Keep the rest.
  - Add "the check ledger can never be edited directly, at any stage": `editAllowed` is false for `.pi/task/checks.json` at every stage, for every role and for `undefined`.
- [ ] 1.7 In `plugins/lifecycle/test/prompts.test.ts`, delete "a review fix that changes a scenario goes back through design". Add "review fixes are amended in review and re-checked at monitor". It uses `hasLines` with the lines of tasks 4.1, 4.2 and 4.4 on the sections the scenario names. For the PR section, it asserts the line from task 4.5 contains "runs every check (a check that already passed on the same code is not run again)" and that the section does not contain "re-runs every check". It uses `assert.doesNotMatch` for the two removed phrases on both whole files.
  - Change TASK-297's test "the lead gives a reason when it takes an approved spec back to design". After TASK-297's round 1 its body wants exactly one Review line with the exact text "Call `set_stage` with `stage: "design"` and a `reason` that tells the user why the approved contract must change". Replace the whole body, whatever form it has after the merge. It now reads both the Build and the Review sections with `section()`. It asserts that one line of each matches `/`set_stage`with`stage: "design"`and a`reason`.*approved contract.*next approval card/`. The Build line also contains "specs changed after the design was approved", and the Review line also contains `amend_contract`. These are the lines of tasks 4.3 and 4.5.
- [ ] 1.8 Run each new or changed test and confirm it fails for the expected reason.

## 2. Plugin code

- [ ] 2.1 New `src/ledger.ts` and `checksPath(root)` in `src/state.ts` (decision 7): `readLedger(root)`, `recordRun(root, run)`, `codeState(root, exec)` and `passedOnSameCode(root, command, tree, exec)` (decision 8).
- [ ] 2.2 `src/gates.ts` (decisions 8 and 9):
  - Add `folderFingerprint(dir)` with today's body of `specFingerprint`, with one fix: the files it hashes are every path from `specFiles(join(dir, "specs")).sort()` (from `src/spec.ts`), keyed by their path relative to `dir`. Before, they came from `parseChange(dir).requirements`, which skips a file with only REMOVED or RENAMED entries (design.md decision 9, spike 14). Keep the whitespace normalisation. `specFingerprint(root, change)` returns `folderFingerprint(changeDir(root, change))`. Run the whole `gates.test.ts`: the existing fingerprint tests must still pass.
  - Move the check loop of `buildToPr` into `runChecks(root: string, scenarios: Scenario[], exec: Exec): Promise<string[]>`, with the ledger skip and record of decisions 7 and 8. `buildToPr` calls it. Keep its failure texts and the dedupe by command.
  - Add `findChangeDir(root, change): string | undefined`.
  - Give `monitorEntry` a third parameter `spec?: { change: string; approvedSpec?: string }` with the steps and failures of decision 9.
- [ ] 2.3 `src/gate-agent.ts`: add `"amendment"` to `GateKind` with the five checklist items of decision 6, word for word.
- [ ] 2.4 New `src/amend.ts` (decisions 3, 4 and 11). It writes no comparison of its own. It uses TASK-297's `approvedCopyDir` and `specChanges`.
  - `amendmentChanges(root: string, change: string, current: string): { groups: DesignOutline["groups"]; checked: Scenario[]; gateText: string }`, by decision 4. `current` is the snapshot's change folder.
  - `amendmentFiles(root: string, change: string, current: string, gateText: string): GateFile[]`: the three inputs of decision 6, in that order, with `proposal.md` read from `current` and the approved specs from `approvedCopyDir(root, change)`.
  - `approvedPlanPath(root)` returns `join(taskDir(root), "approved-plan.md")`. `saveApprovedPlan(root, text)` writes `text` to it.
  - `withoutFixRounds(text)`, and `planDiff(before, after, exec): Promise<string>`, which returns the diff in a fenced `diff` block (the fence is three backticks, or one more than the longest backtick run in the diff).
- [ ] 2.5 `src/guard.ts` (decisions 7 and 10): add `.pi/task/checks.json` to `PROTECTED_FILES`; the designer's delta-spec refusal skips the review stage. Update the doc comment.
- [ ] 2.6 `extensions/lifecycle.ts`:
  - In `setStage` into build, for a Plan task only: read the plan once into `shown`, use it as the card message, and call `saveApprovedPlan(root, shown)` after the confirm. A Spec task's copy is already saved by TASK-297's code. Do not add a second save.
  - In `scriptGate` for monitor, pass `{ change: state.change, approvedSpec: state.approvedSpec }` when the task is a Spec with `change` set.
  - Change the designer's refusal message to the text in decision 10. Add the refusal message for `.pi/task/checks.json` from decision 7.
  - Register `amend_contract` on `setStageQueue`, with the steps of decisions 2, 5 and 11. In decision 2:
    - step 3 makes `snapshot = snapshotChange(root, change)`, and steps 3 to 8 read only the snapshot;
    - the whole of steps 3 to 11 is wrapped in `try`/`finally`, and the `finally` deletes the snapshot;
    - step 9 compares the live texts with `shown` using `sameTexts`;
    - step 11 calls `saveApprovedCopy(root, change, shown)` and then `writeState`, each in its own `try`/`catch`, and calls `restoreApprovedCopy(root)` when `writeState` throws, with the refusal texts given there. The Spec card uses `designChanges(root, change, reason)` as decision 5 says. Description: "Record a change to the approved contract during review, without leaving review. Only the task lead may call it, only in the review stage, after the implementer has pushed the fixes. In a Spec task it runs an independent check of the amendment and the checks of added and changed scenarios only, then asks the user on a card that shows only the changes since approval. In a Plan task it asks with the plan diff." Parameter `reason` (required string): "Why the contract changes, in one or two sentences. Shown to the user."
- [ ] 2.7 Run the tests of tasks 1.1 to 1.6 until they pass. The test of task 1.3 also needs the `scriptGate` wiring of task 2.6.

## 3. Unchanged behaviour

- [ ] 3.1 Run `node --test "plugins/lifecycle/test/**/*.test.ts"`. Every test passes, including `lifecycle-approval.test.ts`, `lifecycle-plan-approval.test.ts` and the existing `gates.test.ts` monitor tests.

## 4. Instructions

- [ ] 4.1 In `plugins/lifecycle/prompts/designer.md`, section "Review findings", replace the line that starts "- If a fix changes what a scenario says" with these two lines:

  ```markdown
  - Fixing a test, adding a regression test, or changing code so a check passes is not a contract change, as long as every scenario's text and its `Verified by` command stay the same. Such fixes go only into the fix plan.
  - If a fix changes what a scenario says (in a Plan task, what the approved plan does), change the contract yourself in the review stage: edit the change's delta specs (in a Plan task, the plan file above its `Review fix round` sections). Give every new or changed scenario a "Verified by" line, and put its test in the fix plan, with a task to commit your spec edits with the fix. Report each added, removed or reworded scenario to the lead. The task does not go back to design: the lead records the change with `amend_contract` after the fixes are pushed.
  ```

- [ ] 4.2 In `plugins/lifecycle/prompts/lead.md`, section "Review", replace the bullet that starts "- If the designer reports that a fix changes what a scenario says" (as TASK-297 left it, with its `reason` sentence) with these two lines:

  ```markdown
  - If the designer reports that it changed the contract (added, removed or reworded scenarios; in a Plan task, changed what the plan does), the task stays in review and does not go back to design. Send the implementer the fix round as usual. When it reports the fixes pushed, call `amend_contract` with a `reason` before the second pass. It runs an independent check of the amendment and only the checks of the added and changed scenarios, then asks the user on a card that shows only the changes since approval; in a Plan task it asks with the plan diff. If it refuses, send its output to the designer for a contract problem or a failed amendment check, or to the implementer for a failing scenario check. This stays the same fix round.
  - If `amend_contract` says the approved copy cannot be trusted, call `set_stage` with `stage: "design"` and a `reason` that tells the user why the approved contract must change; the user sees it on the next approval card. The designer keeps its contract change, and the fixes go through build, pr and review again.
  ```

- [ ] 4.3 In `plugins/lifecycle/prompts/lead.md`, section "Build", insert this line right after the line that starts "- If the gate fails, send the gate's full output to the implementer":

  ```markdown
  - If the `set_stage` call with `stage: "pr"` says the specs changed after the design was approved, call `set_stage` with `stage: "design"` and a `reason` that tells the user why the approved contract must change; the user sees it on the next approval card. Then send the spec change to the designer.
  ```

- [ ] 4.4 In `plugins/lifecycle/prompts/lead.md`, section "Review", insert this line right before the line that starts "- When no blocking finding is open":

  ```markdown
  - In a Spec task, the `set_stage` call with `stage: "monitor"` runs every scenario check on the final code, and skips a check that already passed on the same code. If nothing changed since the PR gate, it runs nothing. After code changes from review fixes, every check runs once more. If a check fails, send the gate's full output to the implementer, and call `set_stage` with `stage: "monitor"` again when it reports.
  ```

- [ ] 4.5 In `plugins/lifecycle/prompts/lead.md`, section "PR", replace "The `set_stage` call with `stage: "pr"` re-runs every check," with "The `set_stage` call with `stage: "pr"` runs every check (a check that already passed on the same code is not run again),". Keep the rest of the line.
- [ ] 4.6 Run `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "review fixes are amended in review and re-checked at monitor"`, `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead gives a reason when it takes an approved spec back to design"` and the whole `prompts.test.ts`.

## 5. Final checks

- [ ] 5.1 Run every scenario command of this change and confirm each exits 0.
- [ ] 5.2 Run `pnpm check`.
