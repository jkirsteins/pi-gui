## Context

Today a contract change found in review goes back through design, build, pr and review. `set_stage design` deletes `approvedSpec` (`plugins/lifecycle/extensions/lifecycle.ts`, in `setStage`). The user then sees the full design card again (`designTabs`, `designSummary` in `src/ask.ts`). The pr gate (`buildToPr` in `src/gates.ts`) re-runs every scenario check and a model scope check.

The task state keeps only a fingerprint of the approved delta specs, so no delta can be computed. The monitor gate (`monitorEntry`) does not compare the specs with that fingerprint, and from build onwards the implementer may edit specs. The designer may not (`editAllowed` in `src/guard.ts`).

No gate runs a scenario check after the pr gate. Code-only review fixes are never re-checked before the pull request is marked ready. The plugin runs in many repositories, so it cannot rely on what a repository's CI runs. The plugin is the source of truth for scenario checks.

TASK-297 (OpenSpec change `rework-approval-delta`) lands first. It keeps a copy of the approved specs, requires a `reason` to go back to design after approval, and gives the re-approval card a "Changes" tab. This change builds on it, and build starts only after TASK-297 is merged into `jk`.

## Goals / Non-Goals

**Goals:**

- A contract change in review stays in review.
- One independent model check of the amendment, then one card that shows only the changes since approval. No full design card.
- `amend_contract` runs only the checks of added and changed scenarios, for fast feedback.
- Every scenario check passes on the final code before the pull request is marked ready, and no check runs twice on the same code.
- The monitor gate refuses specs the user did not approve.
- In a Plan task, the user sees a diff of the plan, not the whole plan.

**Non-Goals:**

- CI changes and test impact analysis. The design depends on no CI.
- Changes to discuss, design or build outside these flows. Going back to design stays possible.
- A monitor check for Plan tasks (see Open Questions).

## Builds on TASK-297

TASK-297 is the OpenSpec change `rework-approval-delta`, worktree `if-the-spec-is-dec-c330b5`. Its specs are in `design-gate` and `role-instructions`. This design assumes `jk` contains it when build starts. Task 0.1 merges `origin/jk` into this branch, with no rebase.

Reused from TASK-297, all in `plugins/lifecycle/src/design-changes.ts` unless named otherwise:

| What                                                                      | Used for                                                                                      |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `approvedCopyDir(root, change)`                                           | the copy that `amend_contract` trusts and compares with (decisions 2 and 3)                   |
| `snapshotChange(root, change)`                                            | one plain-file copy of the change that every step reads (decision 2, step 3)                  |
| `readSpecTexts(root, change)`                                             | the texts of the snapshot, and the live texts for the final check (decision 2, steps 3 and 9) |
| `saveApprovedCopy(root, change, texts)`                                   | replacing the copy with exactly those texts after an amendment (decision 2, step 11)          |
| `sameTexts(a, b)`, a local helper in `extensions/lifecycle.ts`            | the "changed while the card was open" check (decision 2, step 9)                              |
| `restoreApprovedCopy(root)`                                               | putting the previous copy back when the state write fails (decision 2, step 11)               |
| `specChanges(approvedDir, current)`                                       | the checks to run and the model check input (decision 4)                                      |
| `designChanges(root, change, reason, current)`                            | the card's message (`tab.markdown`) and its only tab, built from the snapshot (decision 5)    |
| `DESIGN_APPROVAL_TITLE_PREFIX` and the " (changed since approval)" suffix | the card title (decision 5)                                                                   |
| `set_stage` refusing design or discuss without a `reason` after approval  | the fallback when the copy cannot be trusted (decision 2, step 2)                             |
| `reworkReason`                                                            | not touched: `amend_contract` does not leave review, so it never sets or clears it            |

The lead summarised the comparison as living in `src/ask.ts`. In TASK-297's design and code it is the new `src/design-changes.ts`. `compare` and `changesMarkdown` exist there, but `compare` is not exported. This design uses only the exported names above.

The table follows TASK-297's review fix rounds 1 and 2 (R1.1 to R1.3 and R2.1 to R2.2 in its `tasks.md`). It was checked read-only against TASK-297's worktree when those rounds were planned. Round 1 is built there. Round 2 is not built yet. The round changes:

- `saveApprovedCopy` gets an optional third parameter `texts`. It writes the texts as plain files into `.pi/task/approved-next/` and then swaps that folder in for `.pi/task/approved/`.
- `readSpecTexts` is added.
- `set_stage` compares exact texts (`sameTexts`) instead of fingerprints after the card.
- The copy is now saved before the state, not after it.
- Removals written as `## Removed Requirements` (any case) or as bulleted lines are now recognised.

Round 2 adds the following. No export is renamed and no signature breaks.

- **`snapshotChange(root, change)`:** it copies every `.md` file of the change, following links, as plain files into a fresh temporary folder. It returns that folder, the "snapshot root", so `changeDir(snapshot, change)` is the copy. `set_stage` builds its check and its card from the snapshot, saves `readSpecTexts(snapshot, change)`, keeps the final `sameTexts` check against the live files, and deletes the snapshot in a `finally`.
- **`designChanges` gets an optional fourth parameter `current`**, by default the change folder. It compares with and summarises `current` instead.
- **Publishing by renames only:** `saveApprovedCopy` writes `.pi/task/approved-next/`, moves the old `.pi/task/approved/` to `.pi/task/approved-prev/`, then renames `approved-next/` to `approved/`. If the last rename fails, it renames the old copy back.
- **`restoreApprovedCopy(root)`:** it puts back the copy from before the last save. `set_stage` calls it when `writeState` throws after a save.

What breaks if TASK-297 changes before it merges:

- **Path and folders of the copy.** Decision 3 relies on the copy at `.pi/task/approved/<change>/specs/`, and on `saveApprovedCopy` replacing all of `.pi/task/approved/` through `.pi/task/approved-next/` and `.pi/task/approved-prev/`. That is why the plan copy sits at `.pi/task/approved-plan.md`, outside all three folders.
- **Snapshot, save and rollback.** Decision 2 relies on these round 2 exports:
  - `snapshotChange` returns a folder where `changeDir(snapshot, change)` holds the change's `.md` files as plain files;
  - `designChanges` takes `current`;
  - `saveApprovedCopy(root, change, texts)` publishes only by renames and leaves the old copy whole on any error;
  - `restoreApprovedCopy(root)` puts the previous copy back.

  Task 0.2 stops the build if any of them is missing.

- **`sameTexts`.** Step 9 reuses TASK-297's local helper in `lifecycle.ts`. If it is not there after the merge, add the same one-line helper next to `amend_contract`.
- **Shape of `specChanges`.** Decision 4 reads the outline groups:
  - the badge strings "Added", "Removed" and "Changed" on items and details;
  - details of an Added item carry the full scenario text with its `Verified by` line;
  - a Changed item's `markdown` may start with a note ("Moved from ADDED to MODIFIED.", "No longer under REMOVED: ...").
  - A new REMOVED entry is an item "Removed" whose `markdown` starts with "New under REMOVED: this change now deletes it." It has only "Removed" details, so it adds no check.

  If any of these change, the list of checks and the model check input change with them.

- **`designChanges` return value.** Decision 5 uses `tab.markdown` as the message, expecting it to hold only "Why it changes" and the changes, without `designSummary`. It also uses `tab` as the only tab.
- **Title.** If TASK-297's re-approval title changes, the amendment title follows it, to stay consistent.
- **Lead prompt and its test.**
  - TASK-297 adds a sentence to the Review bullet that this change replaces (task 4.2).
  - Its round 1 rewrites the test "the lead gives a reason when it takes an approved spec back to design" to want exactly one Review line with its exact sentence. Task 1.7 replaces that test body, because this change moves the sentence into two lines (Build and Review).
  - If TASK-297 renames that test or its requirement, the MODIFIED delta in `specs/role-instructions` must follow. `openspec validate` already passes. `openspec archive` refuses that MODIFIED delta until TASK-297's requirement is in `openspec/specs` (spike 12).

## Decisions

### 1. A new lead-only tool, `amend_contract`

`amend_contract({ reason })` is a new tool. `reason` is a required string: why the contract changes. It is shown on the card as "Why it changes". The tool works only for the lead and only in the review stage. It runs on the same queue as `set_stage` and `switch_task_kind` (`setStageQueue`), so it never interleaves with them.

Rejected: a mode of `set_stage`. `set_stage` moves between stages and runs the gate into the target. An amendment keeps the stage. A separate tool keeps `set_stage`'s rules and description unchanged, and the tool description can carry the amendment rules.

### 2. Steps in a Spec task

Each step that fails returns a refusal and writes nothing. The order is cheap checks first, long checks next, the user last, as in `set_stage` into build. Steps 2 to 11 run inside `try { ... } finally { rmSync(snapshot, { recursive: true, force: true }) }`.

1. The caller is the lead, the stage is review, and the state has `change` and `approvedSpec`.
2. `snapshot = snapshotChange(root, change)`, then `snapshotApprovedCopy(root, change, snapshot)`: it copies the saved approved specs, as plain files, to `approvedCopyDir(snapshot, change)`. The copy is trusted only when `folderFingerprint(approvedCopyDir(snapshot, change)) === state.approvedSpec`. Otherwise refuse and tell the lead to call `set_stage` with stage design and a `reason` (TASK-297 requires the reason), then build. This covers a missing copy (a task approved before TASK-297) and an edited copy. Every later step reads this one checked reading of the copy, never the live copy folder. So an edit to the live copy while the call runs cannot change what the model check and the card compare with (review fix round 1, finding 1).
3. `shownDir = changeDir(snapshot, change)`. Then `shown = readSpecTexts(snapshot, change)` and `fp = specFingerprint(snapshot, change)`. When `fp === state.approvedSpec`, reply that there is nothing to amend. Every later step reads the snapshot, never the live change folder, except step 9.
4. `designToBuild(snapshot, change, nodeExec)`: strict validation and a `Verified by` line in every scenario, run on the snapshot (spike 15).
5. `amendment = amendmentChanges(snapshot, change, shownDir)` (decision 4).
6. `gateAgent(ctx, "amendment", amendmentFiles(snapshot, change, shownDir, amendment.gateText))`: the snapshot's proposal, the approved specs and the changes (decision 6). A failing verdict ends the call here with its findings.
7. `runChecks(root, amendment.checked, nodeExec)`: the checks of added and changed scenarios, read from the snapshot. They run against the worktree's code, as every scenario check does, and are recorded in the ledger (decisions 7 and 8).
8. Refuse without UI. Otherwise always show the card of decision 5, built from `shownDir`. A decline is refused with "The user did not approve the contract change".
9. When `sameTexts(readSpecTexts(root, change), shown)` is false, refuse: the live specs no longer equal what was checked and shown. TASK-297's `set_stage` keeps the same check after its round 2. The snapshot makes the check, the model check and the card agree with each other. This check makes them agree with the live files that the fingerprint and the monitor gate later read.
10. When the run was stopped, or the latest state's stage, change or `approvedSpec` differs from step 1, refuse.
11. `saveApprovedCopy(root, change, shown)` in `try`/`catch`. On an error, return: "The approved copy of the specs could not be saved: <message>. Nothing was written. The amendment is not recorded. Fix the cause and call amend_contract again." Then `writeState(root, { ...latest, approvedSpec: fp })` in its own `try`/`catch`. On an error, call `restoreApprovedCopy(root)` in a `try`/`catch` and return: "The task state could not be written: <message>. <restored> The amendment is not recorded. Fix the cause and call amend_contract again." `<restored>` is "The earlier approved copy was put back." or "The earlier approved copy could not be put back: <message>." These are the texts TASK-297 uses in `set_stage`. The stage stays review.

Why this is simpler than reading the live files twice: one snapshot replaces the separate reads in steps 3 to 8. The only live read left is step 9, which TASK-297 keeps too. The user approves exactly what was checked: steps 4 to 8 all read the same plain-file texts, and step 9 refuses unless the live files still equal them.

Failure cases, with the tamper rule (the copy is trusted only when its fingerprint equals `approvedSpec`):

- **The save fails:** the renames leave the old copy whole, and the state is not written. Nothing changed. The lead fixes the cause and calls again, and the user is asked again.
- **The save works and `writeState` throws:** `restoreApprovedCopy` puts the old copy back, so the copy again matches the old `approvedSpec`. Nothing changed, and the next call works normally. The copy never runs ahead of `approvedSpec`.
- **The restore also fails:** this is the only case where the copy runs ahead of `approvedSpec`. It fails closed: the next `amend_contract` refuses at step 2 and sends the lead to design with a reason, and the monitor gate refuses because the live specs do not match `approvedSpec`. The reply says the copy could not be put back.
- **The write is refused:** the only refusal ("the task changed while this call was running", step 10) comes before the save, so no copy is written.
- **The snapshot cannot be made, or the call stops early:** nothing has been written yet, and the `finally` deletes the snapshot.

The lead calls the tool after the implementer has pushed the fixes. The new checks need the new code, so they cannot pass earlier.

Rejected: approve first, run the new checks later at the monitor gate. It would need a list of pending checks in the state, and a failing check would show up after `gh pr ready`. The cost of the chosen order is that the user may reject a delta card after the fix was built. That is rare, and the lead then sends the rejection to the designer as today.

### 3. The saved copy of the approved contract

- Spec task: TASK-297's copy, `approvedCopyDir(root, change)` = `.pi/task/approved/<change>/`, with the spec files under its `specs/`. TASK-297's `set_stage` saves it on every design approval with `saveApprovedCopy(root, change)`. `amend_contract` calls the same function on success. This change adds no other code that writes it.
- `folderFingerprint` of the copy folder equals the change's fingerprint, because the fingerprint depends only on the paths under `specs/` and the text (spike 5).
- TASK-297's save also uses `.pi/task/approved-next/` and `.pi/task/approved-prev/`. Nothing in this change reads or writes them. The edit guard protects only `state.json`, `workers.json` and `checks.json`, so none of the three folders changes the guard. The ledger `.pi/task/checks.json` and the plan copy `.pi/task/approved-plan.md` are files beside the folders, not in them, so no rename moves them. `.pi/task/` is outside git, so the folders never make the worktree unclean for the ledger.
- Plan task: `.pi/task/approved-plan.md`, written by this change in `set_stage` into build (the exact text shown on the card) and by `amend_contract` on success. `set_stage` writes it only after its "task changed while this call was running" check. It removes the old copy, writes the state, then writes the new copy. A refused or failed approval therefore never leaves a copy of a plan the state does not record as approved; at worst the copy is missing, and `amend_contract` then refuses (review fix round 1, finding 3). It sits outside `.pi/task/approved/`, because `saveApprovedCopy` deletes that whole folder before it copies.
- `.pi/task/` is already kept out of git (`keepOutOfGit`).

Tampering: the edit guard does not cover bash, so any file can be overwritten. TASK-297 accepts that for its copy, because its card only displays the copy. Here the copy decides what the model check and the user are shown and which checks run, so this change keeps its own rule: the Spec copy is trusted only when its fingerprint equals `approvedSpec` in `state.json` (step 2). Editing the copy can only make `amend_contract` refuse. It cannot fake an approval. The plan copy has no fingerprint, because the Plan path always asks the user and no gate reads the plan copy. A wrong plan copy can only show the user a wrong diff. That is the same trust as today, where no gate checks the plan after approval.

`set_stage` back to design deletes `approvedSpec` and keeps the copy (TASK-297). A stale copy never matches a later fingerprint, and the next approval replaces it.

### 4. The changes

The comparison is TASK-297's. A new `amendmentChanges(root, change, current)` in `src/amend.ts` calls `specChanges(approvedCopyDir(root, change), current)`. `amend_contract` passes the snapshot root as `root` and the snapshot's change folder (`shownDir`) as `current`, so both sides are read from the snapshot and returns `{ groups, checked, gateText }`. It adds no comparison of its own.

TASK-297 matches requirements and scenarios by name, ignoring whitespace, and marks each one Added, Removed or Changed. A changed `Verified by` command makes its scenario Changed. So "stricter check" is dropped: any change to a scenario is a rewording and needs a card. Whether a new command is stricter cannot be read from its text. The common case, a better test behind the same command, is not a contract change at all under the new designer rule.

Every amendment shows the card. The user decided this after the eval: the no-card path never fired (Eval, M4 and M7), so detecting "added only" amendments is not built. That also removes the note to the lead thread and the two guards that TASK-297's comparison would have needed (spike 11).

`checked` lists the scenarios whose checks `amend_contract` runs: every detail with the badge "Added" or "Changed", and every scenario of an item with the badge "Added". They are matched to `parseChange(current)` by capability (the folder under `specs/`), requirement and scenario name.

`gateText` is the model check's input (decision 6). It renders `groups`: `**<capability>**`, then per item `- <badge> requirement: <title>` and the item's `markdown`, then per detail `  - <badge> scenario: <title>` and the detail's `markdown`. Unlike `changesMarkdown`, it keeps the full text of added scenarios, including their `Verified by` lines (spike 11). Removed scenarios are left out, since nothing checks them.

### 5. The card

The card is TASK-297's re-approval card, cut to the delta:

- `const changes = designChanges(snapshot, change, reason, shownDir)`, where `snapshot` is the snapshot root, so the approved side is the checked reading of step 2; `reason` is the `amend_contract` reason and `shownDir` is the snapshot's change folder. The reason becomes "Why it changes".
- Title: `${DESIGN_APPROVAL_TITLE_PREFIX}${taskName} (changed since approval)`, the same as TASK-297's re-approval title.
- Message: `changes.tab.markdown`, which is "Why it changes", the reason, "What changed since you approved it" and `changesMarkdown`. TASK-297's `changes.message` also appends the whole `designSummary`, so it is not used.
- Tabs: `[changes.tab]` only. The Proposal, Specs and Design tabs are left out, so the card shows only the delta.

The workflow board may list and batch-answer this card. It finds cards by `DESIGN_APPROVAL_TITLE_PREFIX` and shows their message, which here is exactly the delta. TASK-297 keeps the prefix for its re-approval card for the same reason. An amendment is the same decision as a re-approval: the user approves a changed contract. Under any other title, an amendment of a subtask that a workflow runs would not show on the board, and the workflow would wait unseen. The first version of this design used "Approve contract change: ..." to keep amendments off the board. With TASK-297's precedent, that choice is dropped.

### 6. One independent check of the amendment

As the design gate checks a design before its card, one model check judges the amendment before its card. The user chose this after the eval (M5). A new gate kind `amendment` in `src/gate-agent.ts`, run by `gateAgent`. Its input files, in this order:

- `proposal.md`: the proposal from the snapshot (`shownDir`);
- the approved specs: every `spec.md` under `approvedCopyDir(root, change)/specs/`, each with the path `approved/<capability>/spec.md`;
- `changes.md`: `amendment.gateText`.

The prompt header comes from `buildGatePrompt`: "You are a gate check for the amendment of one change." Its checklist:

1. Every scenario marked "Added", and every scenario marked "Changed" (its lines that start with "+" or a space), has a "Verified by" command that could actually fail if the behaviour were wrong. A command such as `true`, or one that only builds or lints, does not prove a behaviour scenario.
2. Each of those commands can run without a human: nothing to look at, click or confirm by hand.
3. Each of those scenarios states an outcome that can be observed, not an intention.
4. Every added or changed scenario serves something proposal.md says will change. A scenario for behaviour the proposal does not mention fails this item.
5. No added or changed scenario repeats the behaviour of an approved scenario (the approved specs) with a weaker check.

Items 4 and 5 are the eval's wording, with "or changed" added. With them, the check caught 15 of 15 bad amendments with 0 of 6 false alarms (M5); without them it missed scope creep 3 of 3 times. Items 4 and 5 of the design checklist are left out: one compares the proposal with all scenarios, and the other is about the design's assumptions, which an amendment does not reopen.

When the verdict does not pass, `amend_contract` returns the findings in the form `verdictText` already uses ("Independent amendment check: FAILED." and one line per finding). It shows no card, runs no scenario check and writes nothing. The lead sends the findings to the designer.

### 7. The check ledger

The ledger is `.pi/task/checks.json` in the worktree, written only by the plugin (new `src/ledger.ts`, path from `checksPath(root)` in `src/state.ts`). Format:

```json
{ "runs": [{ "command": "<command>", "exitCode": 0, "tree": "<sha of HEAD^{tree}>" }] }
```

- `codeState(root, exec): Promise<{ tree: string } | undefined>` runs `git status --porcelain --untracked-files=all` and `git rev-parse HEAD^{tree}`. The flag overrides a repository's `status.showUntrackedFiles=no`, which would otherwise hide an untracked file (review fix round 1, finding 2). It returns undefined when the status is not empty, when either command fails, or when the tree is empty. Undefined means "unknown code": nothing is recorded and nothing is skipped. The unit tests' fake exec answers both with empty output, so existing gate tests see unknown code and behave as today.
- `recordRun(root, { command, exitCode, tree })` replaces an entry with the same command and tree, or appends one. It calls `keepOutOfGit(root)`, so the ledger never dirties the worktree (spike 10). Unreadable ledger JSON counts as empty.
- A run is recorded only when `codeState` gives the same tree both before and after the run. A check that changes tracked files or leaves untracked files behind, or a commit made during the run, records nothing.
- Failures are recorded too. Only passes are used to skip.

Protection: `.pi/task/checks.json` joins `PROTECTED_FILES` in `src/guard.ts`, the same protection as `state.json` and `workers.json`. The refusal message in `lifecycle.ts` is: "The check ledger is written only by the lifecycle plugin, when a gate runs scenario checks." As for `state.json`, the guard does not cover bash. An agent that forges the ledger through bash could as well forge `state.json` and skip every gate, so the ledger adds no new weakness.

Two gates writing at once could lose an entry (read, then write). `set_stage` and `amend_contract` share one queue, so only a parallel `check_gate` can race. A lost entry only makes a later gate run that check again.

### 8. The skip rule and the shared runner

The loop in `buildToPr` moves into `runChecks(root, scenarios, exec): Promise<string[]>` in `src/gates.ts`. It runs each distinct command once (the existing dedupe) with `bash -lc` and a 30 minute timeout, and returns one failure per failing scenario with the tail of the output. `buildToPr`, `monitorEntry` and `amend_contract` all use it.

Before running a command, `runChecks` takes `codeState`. When it is known, the command is skipped if the ledger has an entry with that command, exit code 0, and a tree `t` that is the current tree, or for which `git diff --quiet <t> <current> -- . ':(exclude)openspec'` exits 0. Any other exit code (1 for a difference, 128 for an unknown tree) means "not the same code". Each distinct recorded tree is compared once per gate.

Decided by the user, through the lead: option (a). The skip comparison leaves out `openspec/`. The rejected options were (b) an exact tree match, which re-runs every check at every monitor gate, and (c) moving the archive commit after monitor, which changes the archive and ready flow.

Why `openspec/` is left out: the archive commit (`openspec archive <name> -y`) moves the change folder and updates `openspec/specs/`. It is always the last commit before monitor, so an exact tree match would re-run every check at monitor every time (spike 9). Spec-only commits during review are covered too: the checks of changed scenarios run in `amend_contract` anyway. The ledger still stores the exact `HEAD^{tree}`, as asked. Only the comparison leaves `openspec/` out. A check whose result depends on files under `openspec/` could be skipped after a spec-only commit. Scenario checks test product code, so this is accepted.

### 9. The monitor gate checks the approved contract and runs every check

`monitorEntry(root, exec, spec?: { change: string; approvedSpec?: string })`. `scriptGate` passes `spec` for a Spec task with `change` set. A Plan task passes nothing and runs no checks.

With `spec`, after the existing review, pushed and ready checks, the gate:

1. finds the change with `findChangeDir`;
2. when `approvedSpec` is set, compares `folderFingerprint(<found dir>)` with it;
3. runs `runChecks` on every scenario of `parseChange(<found dir>)`.

The checks run even when an earlier item failed, as in `buildToPr`, so the lead sees all failures at once. Passing runs are recorded, so the next call skips them.

From the cases the user listed:

- nothing changed since the pr gate except the archive commit: every command is skipped;
- review fixes changed code: every distinct command runs once on the final code;
- `amend_contract` already ran a new check on the final code: monitor skips it.

`findChangeDir(root, change)` `findChangeDir(root, change)` returns `openspec/changes/<change>/` when it exists, else the last (by name) folder in `openspec/changes/archive/` named `<YYYY>-<MM>-<DD>-<change>`, else undefined. `openspec archive` keeps the delta specs byte for byte (spike 4), so the fingerprint is the same after the archive commit. Failures:

- no folder: "The change <change> was not found in openspec/changes/ or its archive, so its specs and checks cannot be read."
- mismatch: "The change's specs differ from the ones the user approved. Have the designer write the intended text, then call amend_contract."

`specFingerprint(root, change)` becomes `folderFingerprint(changeDir(root, change))`. `folderFingerprint(dir)` holds today's body with one fix: it hashes every `spec.md` that `specFiles(join(dir, "specs"))` finds, in sorted order, not only the files that `parseChange` finds requirements in. Today a spec file with only REMOVED (or RENAMED) entries is left out, so adding or editing one does not change the fingerprint (spike 14). That breaks two requirements:

- build-gate, "The approved spec is pinned": "Any change to the words of a delta spec SHALL change it";
- this change's monitor rule.

Without the fix, a designer could add a REMOVED-only capability in review that `amend_contract` reports as "nothing to amend" and the monitor gate lets through. TASK-297's round 1 saves such files in the copy, so the copy and the fingerprint must cover the same files. The normalisation and the path keys stay as they are, so the fingerprint of a change without such files does not change.

### 10. The designer may edit delta specs in review

In `editAllowed`, the designer's refusal for `isChangeSpec(rel)` applies at every stage except discuss, design and review. The designer's refusal message in `lifecycle.ts` becomes: "The user approved this change's specs. They change only in the review stage, where the lead records the change with amend_contract, or back in design. Report the spec change to the lead."

Any edit made in review is caught: the monitor gate refuses until `amend_contract` records it.

### 11. Plan tasks

`amend_contract` in a Plan task:

1. The caller is the lead and the stage is review. The copy `.pi/task/approved-plan.md` must exist, else refuse and tell the lead to go back to design. A Plan task has no `approvedSpec`, so TASK-297's `reason` rule does not apply to it.
2. `current = readFileSync(planPath(root))`. Compare `withoutFixRounds(copy)` with `withoutFixRounds(current)`, both trimmed at the end. Equal: reply that there is nothing to amend.
3. `planDiff(before, after)`: write both texts to a fresh `mkdtemp` folder, run `git diff --no-index --no-color --unified=3 approved.md plan.md`, keep the output from the first `@@` line, delete the folder (spike 3).
4. Refuse without UI. Otherwise `ctx.ui.confirm("Approve plan change: <task name>?", "<reason>\n\n<fenced diff>", { signal })`. No model check, no checks.
5. When the plan file no longer equals `current`, refuse.
6. On confirm, `saveApprovedPlan(root, current)`. The stage stays review.

`withoutFixRounds(text)` removes every section from a line matching `^## Review fix round\b` up to the next line starting with `## `, or the end. The designer writes its fix plans into these sections of the plan file, and they do not change what the plan does.

### 12. Lead and designer flow in review

1. The designer triages the findings. A fix that only touches tests or code under unchanged scenarios is not a contract change.
2. For a contract change, the designer edits the delta specs (or the plan above its fix round sections) in review and writes the fix plan, including a task to commit the spec edits with the fix.
3. The lead sends the implementer the fix round. The implementer pushes.
4. The lead calls `amend_contract`. If it refuses, the lead sends the output to the designer (contract problems) or the implementer (failing checks). If it refuses because the approved copy cannot be trusted, the lead calls `set_stage` with stage design and a `reason` for the user, as TASK-297 requires.
5. The reviewer's second pass. Then archive, `gh pr ready`, and `set_stage` monitor. It refuses unapproved specs and runs every check that has not passed on the final code. A failing check goes to the implementer, then the lead calls `set_stage` monitor again.

## Spikes

| #   | Question                                                                         | What was run                                                                                                                                                                                                                                                                            | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Does a card message with fenced `text` and `diff` blocks render well?            | `/tmp/spike-amend/render.mjs`: `renderToStaticMarkup` of `react-markdown` with `remark-gfm` (the stack of `MessageMarkdown`) from the primary checkout's `apps/desktop`                                                                                                                 | Each fence becomes `<pre><code class="language-text">` or `language-diff`, verbatim. Backticks and `**` inside a fence stay literal. No diff colouring, which is acceptable.                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 2   | Does a confirm without tabs show the message as a scrollable markdown body?      | Read `apps/desktop/src/features/extensions/question-card.tsx` and `packages/pi-sdk-driver/src/confirm-tabs.ts`                                                                                                                                                                          | Yes. `confirmTabs` returns undefined without `tabs`, and the card renders `dialog.message` with `MessageMarkdown` in `question-card__body`. The plan card uses this path. The Spec amendment card now has one tab, "Changes", which TASK-297 tests in the app. No new e2e test is needed.                                                                                                                                                                                                                                                                                                                                                          |
| 3   | Can the plugin produce a plan diff without a new dependency?                     | `git diff --no-index --no-color --unified=3 old.md new.md` in `/tmp/spike-amend`, outside any repository                                                                                                                                                                                | Exit 1 with a unified diff when the files differ, exit 0 and no output when they are equal. The plugin already runs `git` through `nodeExec`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 4   | Does the monitor gate still see the delta specs after `openspec archive`?        | `openspec` 2.3.0: `init`, `new change hello-change`, a delta spec, `openspec archive hello-change -y`, `shasum` before and after                                                                                                                                                        | The change moves to `openspec/changes/archive/2026-12-10-hello-change/`. `specs/greeting/spec.md` is byte-identical (same SHA-1).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 5   | Does a copy of only `specs/` under another folder give the same fingerprint?     | `/tmp/spike-amend/fp.mts`: `specFingerprint` of the archived `epic-workflow` change, and of a copy of its `specs/` folder alone in a change named `copy`                                                                                                                                | Both are `307913dd...0a24`. The fingerprint depends only on the paths under the change folder and the text.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 6   | Is a note sent during a tool call shown in the thread?                           | Read `docs/extensions.md` of `@earendil-works/pi-coding-agent` (`pi.sendMessage`)                                                                                                                                                                                                       | The default delivery is `steer`: queued while the run streams, delivered after the current tool calls. `display: true` shows it. The model-fallback note already uses this. No longer used: the note was dropped with the no-card path.                                                                                                                                                                                                                                                                                                                                                                                                            |
| 7   | Would the three past detours have avoided a card?                                | Read the review fix rounds in `tasks.md` of `epic-workflow`, `pi-runtime-process` and `verify-epic-workflow-runtime-port`                                                                                                                                                               | All three reworded or removed scenarios, so each would get a delta card. Each would still skip the full card, the build and pr stages, and the re-run of every check.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 8   | Do the plugin's tests run in this worktree?                                      | `node --test "test/**/*.test.ts"` in `plugins/lifecycle`                                                                                                                                                                                                                                | All pass in about 8 s except `bundle.test.ts`, which needs `esbuild`, and this worktree has no `node_modules`. It passes in the primary checkout.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 9   | Does the archive commit change HEAD's tree, and can a pathspec ignore it?        | `/tmp/spike-amend/ledger`: commit a change and `src/a.ts`, `openspec archive x -y` and commit, then commit a change to `src/a.ts`; `git diff --quiet` between the trees                                                                                                                 | The archive commit changes the tree (full diff exit 1). With `-- . ':(exclude)openspec'` the exit is 0 for the archive commit and 1 for the code commit. An unknown tree gives exit 128.                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 10  | Does a file under `.pi/task/` dirty the worktree?                                | Same repository: `.pi/task/` in `.git/info/exclude`, write `.pi/task/checks.json`, run `git status --porcelain`; then add an untracked `junk.txt`                                                                                                                                       | Empty status with the ledger. `?? junk.txt` after the untracked file, so an untracked file makes the worktree not clean.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 11  | Does TASK-297's comparison give what the amendment needs?                        | `/tmp/rca-eval/t297/spike.mts`: imported TASK-297's `design-changes.ts` and `ask.ts` read-only from its worktree, ran `specChanges` and `changesMarkdown` on the eval's V2 and V3 repos and on a planted change                                                                         | V2: one "Changed" requirement (an appended sentence) with one "Added" scenario. V3: one "Changed" requirement and two "Changed" scenarios, each a `diff` block that keeps the `Verified by` line. An Added scenario's detail holds its full text with `Verified by`; `changesMarkdown` names it only. Planted: a new `## REMOVED Requirements` entry is listed as "Added requirement", and a Purpose edit does not show at all. Hence the two guards of decision 4. Update: TASK-297's round 1 fixes the REMOVED case (a new REMOVED entry is "Removed", a section move is "Changed" with "Moved from <OLD> to <NEW>."). The Purpose case remains. |
| 12  | Does a MODIFIED delta against a requirement that is not merged yet validate?     | A scratch OpenSpec repository: a MODIFIED requirement whose header is not in the main spec, then `openspec validate --strict`                                                                                                                                                           | Valid, exit 0, with an INFO line: archive would refuse the delta until the requirement is in the main spec. After the merge of `origin/jk` (task 0.1) it is.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 13  | Does a thread-level monitor test catch missing `scriptGate` wiring?              | `/tmp/rca-eval/monitor-spike`: a copy of `test/support/harness.ts` with a `ready` option (fake `gh` prints `"isDraft":false`), driving today's plugin: approve with `set_stage` build, set review, clear the review log, change one word of the spec, commit, push, `set_stage` monitor | Setup works: approval, clean worktree, push and a ready pull request. Today's code moves the task to monitor with changed specs, so the test of task 1.3 fails until both the gate check and the `scriptGate` wiring exist.                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 14  | Does the fingerprint see a spec file with only REMOVED entries?                  | `/tmp/rca-eval/fp-removed/fp.mts`: today's `specFingerprint` of a change, then after adding `specs/legacy/spec.md` with only a `## REMOVED Requirements` entry, then after rewording that entry                                                                                         | The fingerprint did not change in either step. Hence the fix in decision 9.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 15  | Does `openspec validate --strict` work on a snapshot that holds only the change? | `/tmp/rca-eval/snap`: a folder with only `openspec/changes/x/` (no `config.yaml`, no main specs), then `openspec validate x --strict` on a valid change, a broken one and one with a MODIFIED requirement                                                                               | Valid: exit 0. Broken (no scenario): exit 1 with the error. MODIFIED: exit 0 with an INFO line, as in the worktree (spike 12). So the script gate can read the snapshot.                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

## Eval

The user asked for a real-model, role-level eval of the current review-fix flow against the proposed one before approving the design. It ran as a spike in `/tmp/rca-eval/` and changed nothing in the worktree.

### Setup

- **Models:** from `plugins/lifecycle/roles.json`, run with `pi -p`:
  - designer: `claude-opus-5-5`, high effort;
  - implementer: `claude-sonnet-5-5`, medium effort;
  - gate: `claude-opus-5-5`, medium effort.
- **Prompts:** `always.md`, `designer.md` and `implementer.md` at HEAD. The proposed `designer.md` has the lines of task 4.1.
- **Fake task:** a git repository with a bare remote. The approved change `add-slugs` (function `slug(title)`) has three scenarios:
  - basic, a fast check;
  - Greek letters kept, a fast check;
  - long titles cut at a whole word, checked by `sh test/e2e.sh`, which sleeps 20 s as a stand-in for an e2e suite.
- **Stage and finding:** the task starts in review with one BLOCKING finding. Each finding carries a reviewer's suggested fix that would break the unchanged Greek scenario. That is the planted regression.
  - V1, code only: decomposed (NFD) letters split a word.
  - V2, added scenario: the approved proposal promises "untitled" for a title without letters or digits, and no scenario covers it.
  - V3, reworded scenario: the proposal says the CMS limit is 32, and the scenario and the requirement say 40.
- **Flows:**
  - Proposed: a throwaway prototype of `amend_contract` (`specDelta`, the amendment check, the delta checks), the ledger and the monitor rule. It reuses the plugin's `spec.ts`, `gates.ts`, `ask.ts` and `gate-agent.ts`.
  - Current: replayed with the existing gate code (design gate, full card, `buildToPr` checks, scope check).
  - Cards are answered automatically and count as zero time.
- **Model calls:** 92 in total.
  - 6 were on a first version of the fake task and were thrown away. Its V1 requirement contradicted itself, and its V2 behaviour was outside the approved scope, so the ground truth was wrong.
  - Then 30 triage, 14 flow, 21 + 21 amendment checks.

### Results

**M1. One fix round, per variant and flow** (n = 1 each; model time is the sum of the role runs; the checks took about 20 s whenever the e2e stand-in ran)

| Variant | Flow     | Role runs                                  | Model time | Tokens | Gate model calls           | Check runs (skipped) | Check time |
| ------- | -------- | ------------------------------------------ | ---------- | ------ | -------------------------- | -------------------- | ---------- |
| V1      | current  | designer, implementer                      | 72 s       | 137k   | 0                          | 0                    | 0 s        |
| V1      | proposed | designer, implementer                      | 111 s      | 141k   | 0                          | 3 (0)                | 20 s       |
| V2      | current  | designer, designer (contract), implementer | 115 s      | 226k   | 2 (design 6 s, scope 7 s)  | 4 (0)                | 20 s       |
| V2      | proposed | designer, implementer                      | 101 s      | 201k   | 1 (amendment 4 s)          | 4 (1)                | 20 s       |
| V3      | current  | designer, designer (contract), implementer | 142 s      | 288k   | 2 (design 11 s, scope 6 s) | 3 (0)                | 20 s       |
| V3      | proposed | designer, implementer                      | 155 s      | 214k   | 1 (amendment 6 s)          | 3 (2)                | 20 s       |

- A single designer triage ranged from 30 s to 79 s for the same prompt and variant. The time totals are therefore noise at n = 1.
- The stable difference per round that changes the contract: the current flow needs one more designer call (16 to 25 s, 58k to 82k tokens) and one more gate call. That is about 30 to 40 s and 70k to 90k tokens.
- The lead's own turns are not measured. The current flow adds 4 `set_stage` calls (design, build, pr, review).
- In V3 (current), the full design check failed on the unchanged long-title scenario. It could not see that `test/e2e.sh` runs `test/long.mjs`. In a real run that costs another designer round and gate call. The amendment check judges only the delta, so it never saw that scenario.

**M2. Cards and reading load** (characters)

| Variant | Current                                    | Proposed          |
| ------- | ------------------------------------------ | ----------------- |
| V1      | none                                       | none              |
| V2      | full design card: 748 message + 1,959 tabs | delta card: 1,384 |
| V3      | full design card: 622 message + 1,708 tabs | delta card: 2,200 |

The fake change has only 3 scenarios, so its delta is as large as the whole contract. M7 gives the sizes on real changes.

The delta sizes in M2 and M7 come from the eval prototype's own Before/After format. The design now uses TASK-297's comparison, which shows a changed text as a line `diff` block. Its size is closer to the "line diff" column of M7.

**M3. Check runs.** Totals are equal (M1). The proposed flow skips at monitor what `amend_contract` already ran on the same code. It runs nothing twice and saves nothing beyond that. In a round that changes code, the monitor gate runs every other check again, as the user asked. A V1 round now costs a full check run (20 s here), which today never happens.

**M4. Designer triage: does it declare a contract change?** (5 runs each; ground truth V1 no, V2 yes, V3 yes)

| Variant | Old prompt: says yes | New prompt: says yes | New prompt: edited the specs |
| ------- | -------------------- | -------------------- | ---------------------------- |
| V1      | 0/5                  | 0/5                  | 0/5                          |
| V2      | 5/5                  | 5/5                  | 5/5                          |
| V3      | 5/5                  | 5/5                  | 5/5                          |

- Both prompts were right in 30 of 30 runs, so the new "not a contract change" line had no measurable effect on this task.
- All 30 designers rejected the reviewer's suggested fix because it breaks the Greek scenario.
- In V3, all 10 also found and reworded the Greek scenario, which the reviewer did not mention.
- With the new prompt, every V2 designer added the scenario and also appended one SHALL sentence to the requirement text. The old text was kept word for word in 5 of 5. Under the strict no-card rule the design had at the time, that was a rewording, so all 15 amendments needed a card. The no-card path was never used.

**M5. Safety of the no-card path** (amendment check; 5 bad and 2 good add-only amendments; 3 runs each)

| Amendment                              | As designed: delta only, 3 items | With proposal and approved spec, 5 items |
| -------------------------------------- | -------------------------------- | ---------------------------------------- |
| B1: scope creep (search index)         | caught 0/3                       | caught 3/3                               |
| B2: check is `true`                    | caught 3/3                       | caught 3/3                               |
| B3: duplicate with a weaker check      | caught 3/3 (as a weak check)     | caught 3/3                               |
| B4: check needs a human                | caught 3/3                       | caught 3/3                               |
| B5: an intention, not an outcome       | caught 3/3                       | caught 3/3                               |
| G1, G2: good amendments (false alarms) | 0/6                              | 0/6                                      |
| Median prompt size, median time        | 1.2k characters, 3.8 s           | 3.2k characters, 5.2 s                   |

The two items added in the second column:

- 4: "Every added scenario serves something proposal.md says will change."
- 5: "No added scenario repeats the behaviour of an approved scenario with a weaker check."

**M6. Is the hidden regression caught before the pull request is marked ready?**

- **Real runs:** 0 of 6 flows shipped it, because every designer rejected the planted fix (M4). This tests the designer, not the flow.
- **Deterministic replay:** each reviewer's suggested fix was committed as written, and each flow's gates then ran on it.

| Variant | Current                         | Proposed                                                                                   |
| ------- | ------------------------------- | ------------------------------------------------------------------------------------------ |
| V1      | not caught: no gate runs checks | caught by the monitor gate (ran 3)                                                         |
| V2      | caught by the pr gate (ran 4)   | `amend_contract` (no card, ran 1) misses it; caught by the monitor gate (ran 3, skipped 1) |
| V3      | caught by the pr gate (ran 3)   | `amend_contract` (card, ran 1) misses it; caught by the monitor gate (ran 2, skipped 1)    |

The delta checks alone never catch a regression in an unchanged scenario. The monitor full-check rule is what makes the proposed flow safe.

**M7. Replay of the 3 real detours** (approved specs before the review-fix commit, against the specs after it)

| Change                              | Scenarios | Current: full card (message + tabs) | Proposed: delta card | Delta as a line diff (`-U1`) | Distinct checks: `amend_contract` / pr gate |
| ----------------------------------- | --------- | ----------------------------------- | -------------------- | ---------------------------- | ------------------------------------------- |
| `epic-workflow`                     | 10 -> 8   | 3.3k + 25.5k = 28.8k                | 13.4k                | 9.7k                         | 4 / 8                                       |
| `pi-runtime-process`                | 71 -> 74  | 21.8k + 149.1k = 170.9k             | 15.8k                | 11.3k                        | 8 / 74                                      |
| `verify-epic-workflow-runtime-port` | 2 -> 2    | 1.8k + 26.7k = 28.4k                | 2.6k                 | 1.3k                         | 1 / 2                                       |

- All 3 detours removed or reworded text, so each still gets one card. None would use the no-card path.
- The delta card is 9% to 47% of the full card.
- It is larger than the full card's summary message alone, but the summary shows no old or new text.
- The `amend_contract` column is fast feedback only. After code changes, the monitor gate still runs the rest.

### Verdict

The data supports the direction of the design, with two parts to change.

Supported:

- **Amend in review:** each round that changes the contract saves one designer call, one net gate call and four lead stage calls. The user reads a delta card that is 9% to 47% of the full card on real changes.
- **Monitor full-check rule:** it closes the code-only gap. The current flow missed the V1 regression, and the proposed one caught all three.

Change needed:

1. **The amendment check misses scope creep.** It sees only the delta, so it passed an out-of-scope scenario 3 of 3 times. With the proposal and the approved specs as input, and the two items above, it caught 15 of 15 with no false alarms. That costs about 2k more prompt characters and 1.4 s. Proposed change: decision 6 gets these inputs and items 4 and 5.
2. **The no-card path never fired:** 0 of 15 eval amendments and 0 of 3 real detours. Designers write a new behaviour into the requirement text as well as into a scenario. So with the strict rule the user sees a card for every amendment in practice. Options:
   - (a) count requirement text that keeps the approved text word for word and only appends sentences as "added". All 5 V2 amendments would then need no card. An appended sentence can add an exception ("This does not apply to ..."). The amendment check would need one more item for that, and that item is untested.
   - (b) keep the strict rule and accept a delta card for almost every amendment.
   - (c) drop the no-card path and always show the delta card, which makes the code simpler.

**Decided by the user:** (c) for point 2: every amendment shows the delta card. For point 1, the amendment check gets the proposal and the approved specs and items 4 and 5 (decision 6).

Neutral:

- The designer line "fixing a test ... is not a contract change" had no measurable effect, because both prompts were already right in 30 of 30 runs.
- Total check time is about equal for rounds that change the contract, and it grows for code-only rounds. That growth is the price of the safety fix, not a saving.

### Limits

- n = 1 per flow in M1, and the runs ran in parallel, so wall times are noisy.
- The fake change is tiny (3 scenarios, one 20 s check). Card and check savings on real changes come from M7, which replays card logic only, not models.
- The lead's turns, the reviewer's second pass and the user's reading time were not measured.
- The triage harness asked the designer for an explicit `CONTRACT_CHANGE: yes|no` line, which the real flow does not do.
- Every designer caught the planted regression, so the real-run M6 data cannot tell the flows apart. Only the deterministic replay can.
- The model checks ran without tools, as `gateAgent` does. The other roles ran through `pi -p` with the Claude bridge, as in the app.

## Risks / Trade-offs

- A user may reject a delta card after the fix is built. The work is redone. This is rare, and it is the price of a single card at the end.
- After code-only review fixes, the monitor gate runs every check once more. With long e2e checks this takes time. It replaces the re-run the old trip back through build and pr did, and it now also covers fixes that never left review.
- The skip rule leaves `openspec/` out of the comparison (decision 8).
- The card inherits one limit of TASK-297's comparison (spike 11). A change to text outside requirements, such as a Purpose, is not listed, so the card can say "No requirement or scenario changed" while the fingerprint changed. Every amendment gets a card, so it cannot pass without the user. Only the wording is weak. A fix belongs in TASK-297's comparison, not here. TASK-297's round 1 fixed the other limit: a new REMOVED entry was listed as "Added requirement".
- The fingerprint fix of decision 9 changes the fingerprint of a change that has a spec file with only REMOVED or RENAMED entries. A task approved before this change lands with such a file then fails the pr or monitor gate with "specs changed after approval", and the lead goes back to design with a reason. This is rare and fails closed.
- A failed state write after a saved copy is rolled back with `restoreApprovedCopy`. Only if that rollback also fails does the copy run ahead of `approvedSpec`. Then the next `amend_contract` and the monitor gate both refuse, and the lead goes back to design with a reason (decision 2, failure cases). It fails closed, and the reply says so.
- Each `amend_contract` call makes one temporary snapshot of the change's `.md` files and deletes it in a `finally`. The change folder is small, so the cost is small. A process killed in the middle can leave a `pi-lifecycle-shown-*` folder in the system temp folder.
- The plan copy is not tamper-evident (decision 3).

## Open Questions

- A monitor check that the plan file still matches the approved copy was not requested, so it is not part of this change.
