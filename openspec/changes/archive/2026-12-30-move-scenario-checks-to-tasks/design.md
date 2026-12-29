## Review bar

The checks prove logic, state and text:

- how the `## Scenario checks` section is read, and the design gate's missing, duplicate and orphan failures;
- that the pr and monitor gates and `amend_contract` run the mapped commands, also from an archived change folder;
- that the fingerprint and the approved copy cover the mapping, and ignore the rest of `tasks.md`;
- the text of the approval summary and of the Specs tab outline;
- the lines of the prompts, and that no prompt, source file or main spec mentions `Verified by` lines;
- that the old check script is gone.

They leave out, as accepted risks:

- how pi-gui renders the card. No Electron test is added. The card's data is checked.
- what the design and amendment models do with the changed checklist text. Only the text is checked.
- Spec tasks in other worktrees whose changes still use `Verified by` lines. See Transition.
- The archive step of this change itself. The monitor gate skips a check that passed on the same code outside `openspec/`, so it does not re-run the check for leftover `Verified by` lines after the archive commit. Task 8.1 runs it by hand.

## Context

The lifecycle plugin reads each scenario's check from a `- **Verified by:**` line inside the scenario (`src/spec.ts`, `parseChange`). The design gate needs one per scenario (`src/gates.ts`, `designToBuild`). The pr and monitor gates and `amend_contract` run them (`runChecks`). The approval card lists them (`src/ask.ts`, `designSummary`). The fingerprint and the approved copy cover the delta specs and the review bar (`folderFingerprint`, `readContractTexts`). `bin/check-specs.mjs` runs the lines under `openspec/specs`, but nothing runs it.

## Decisions

### The mapping format

The section is `## Scenario checks` in the change's `tasks.md`:

```markdown
## Scenario checks

### design-gate

#### Every scenario has a runnable check

- A scenario without a check blocks the gate: `node plugins/lifecycle/bin/check.mjs ...`
- A complete change passes: `node ...`
```

- `###` names the capability: the folder of the spec under `specs/`, with `/` between folder names.
- `####` names the requirement, without `Requirement:`.
- Each list item `- <scenario name>: <command in backticks>` maps one scenario. The name ends at the first `: ` that is followed by a backtick. The command runs to the last backtick of the line, as the `Verified by` parser does today.
- Headings and items inside fenced code are ignored, like the review bar reader does.
- The section ends at the next `## ` heading. So review fix rounds and the numbered task groups never count.

Why headings and not a table: commands often contain `|`, which breaks a markdown table. Why not one key per line (`cap / req / scenario`): names may contain `/`, and long keys read badly on the card.

### Reading and the design gate

- `parseChange` stops reading `Verified by` lines. It fills `Scenario.verifiedBy` from the first mapping with the same capability, requirement and scenario name. `Scenario` gets a `capability` field.
- The design gate adds three failures. A scenario without a mapping names its spec file and line, and the exact line to add. A second mapping of the same scenario names `tasks.md` and its line. A mapping whose key matches no scenario names `tasks.md`, its line and its key. Scenarios under REMOVED or RENAMED have no behaviour to check, so a mapping for them is an orphan.
- A `Verified by` line left in a delta spec is plain text. It is ignored, not rejected. That keeps this change and old-format changes readable as text.
- `runChecks`, `buildToPr` and `monitorEntry` do not change. They run `verifiedBy`, which now comes from the mapping. `monitorEntry` reads the archived folder through `findChangeDir`, and `tasks.md` moves with it (spike 4).

### The contract

- `folderFingerprint` hashes the parsed mappings of the section (capability, requirement, scenario, command, in file order) as `tasks.md#scenario-checks`, after the review bar. It does not hash the section text with whitespace squashed: indentation decides whether a line is a mapping, so a whitespace-only edit can change which command runs (review fix round 1). Without mappings, the hash is the same as before. So approvals made before this change keep their fingerprint.
- `readContractTexts` saves the section as `tasks.md` in the approved copy. `snapshotApprovedCopy` copies it, and `amendmentFiles` gives it to the amendment model as `approved/tasks.md`.
- `specOutline` ends each scenario's detail with `- **Check:** <command>`. Everything that compares outlines then sees a changed command as a changed scenario: the amendment card's diff, and `amendmentChanges`, which runs the checks of added and changed scenarios. No second comparison is needed. The Specs tab shows the commands for free.
- `designSummary` does not change. It lists `verifiedBy`, which now comes from the mapping.

### Prompts and checklists

Rule 2 of `always.md`, `designer.md`, `implementer.md`, `babysitter.md`, `reviewer.md` and the two gate checklists in `gate-agent.ts` describe the mapping. `tasks.md` gives the exact new lines.

## Bootstrapping

The gates of this task run in the installed pi-gui app, not in this worktree. `apps/desktop/electron/extensions/lifecycle-builtin.ts` bundles `plugins/lifecycle/src` into the app, and a packaged app reads its prompts from `Contents/Resources/lifecycle`. The running app is `apps/desktop/release/mac-arm64/pi-gui.app` in the primary checkout, built on 2026-12-16 from `jk`. Its `app.asar` still holds the text `has no check. Add a line: - **Verified by:**` (spike 1). The worktree's `.pi-gui/bundled-plugins/lifecycle/` holds only `state.json` and `workers.json`.

So this change is written in the old format. Its delta specs carry `Verified by` lines, and its `tasks.md` has no `## Scenario checks` section. The running app reads those lines at the design, pr and monitor gates and in `amend_contract`, until this task is done. The new code never gates this change. Do not rebuild the app from this branch before the task is done: the new code would find no mapping, and its fingerprint would differ from the approved one.

## Archive

`lead.md` has the implementer archive the change as the last commit of the pull request, before the monitor gate. `openspec archive` copies each MODIFIED block whole into `openspec/specs`, so it would bring this change's own `Verified by` lines back (spike 3). Task 8.1 therefore runs the deletion command again right after the archive, in the same commit. The archived change folder keeps its lines, so the monitor gate still reads its checks and its fingerprint matches.

The `spec-checks` capability goes through a REMOVED delta. This OpenSpec build refuses to remove the last requirement of a spec unless `.openspec.yaml` has `retire_capabilities: true`. With it, the archive deletes `openspec/specs/spec-checks/spec.md` (spike 3). The change sets that flag.

## Transition

16 other Spec tasks are in design, build or review today. Their changes use `Verified by` lines.

- While the app is not rebuilt, they keep working: the running app reads their lines.
- After the app is rebuilt with this change, their pr and monitor gates fail with "has no check" for each scenario. The fix is to add the `## Scenario checks` section and have the user approve it again: back to design, or `amend_contract` in review.
- When they are archived, their `Verified by` lines land in `openspec/specs` again.

Default chosen: no fallback to `Verified by` lines. A fallback is a compatibility shim, and it would keep the old format alive. The user can choose a fallback instead. It would add one scenario: a change without a `## Scenario checks` section reads its `Verified by` lines.

## Spikes

All spikes ran in `/tmp/spike-305-16`, outside the worktree.

1. Which code runs the gates. `ps` shows the running app is the packaged release in the primary checkout. `grep -a` on its `app.asar` finds the old failure text `has no check. Add a line: - **Verified by:**`. Its `Resources/lifecycle` has only prompts, roles and skills. Result: the installed app runs the old parser.
2. The bulk deletion. On a copy of `openspec/specs`, `perl -ni -e 'print unless /^\s*- \*\*Verified by:\*\*/'` on every `spec.md` removed 1,593 lines in 113 files, and left 0 lines that match `^[[:space:]]*- \*\*Verified by:\*\*`. `openspec validate --specs --strict` gave the same 77 passed and 36 failed before and after; the 36 failures are old placeholder Purpose sections and two long requirements. `prettier --check` flagged the same two files before and after (`desktop-remote-api`, `remote-client-core`). The other 18 lines with the words "Verified by" are prose and stay.
3. Archive. In a git copy of `openspec/`, a change with a MODIFIED `design-gate` block that carries `Verified by` lines and a REMOVED `spec-checks` delta validated with `--strict`. A MODIFIED block that left out an existing scenario failed validation: this OpenSpec build needs every current scenario name in a MODIFIED block. The archive refused to remove the last requirement of `spec-checks` until `.openspec.yaml` had `retire_capabilities: true`; then it deleted the spec. The archive copied the `Verified by` lines into `openspec/specs/design-gate/spec.md`. Running the deletion command again left none, and the archived change folder kept its own lines.
4. `tasks.md`. `openspec validate --strict` passes a change whose `tasks.md` has a `## Scenario checks` section with `###` and `####` headings. After the archive, `tasks.md` and its section are in `openspec/changes/archive/<date>-<name>/`.
5. The grep check. `grep -E '^[[:space:]]*- \*\*Verified by:\*\*'` matches a check line, also an indented one, and not a line where the words appear later, on macOS grep.

## Size

The change has 20 scenarios, more than 12. 8 of them are carried word for word inside MODIFIED blocks, because this OpenSpec build refuses a MODIFIED block that drops a scenario (spike 3). Their tests exist; only the fixtures move to `tasks.md`. 12 scenarios are new or reworded.

Keep one change. The parser, the gates, the card, the fingerprint and the prompts must switch together. A split leaves designers writing a format the gates do not read, or the reverse.

The bulk deletion of the main specs' lines is its own task group (section 7) and its own commit. It could be a separate backlog task. But it is one command, and the new "Main specs carry no checks" requirement would be false without it. The user decides.

## Left out

- A fallback to `Verified by` lines for old-format changes. See Transition.
- Rejecting a `Verified by` line in a delta spec. Nobody asked for the guard. The line is ignored.
- A CI job that fails on `Verified by` lines in `openspec/specs`. Not asked. Old-format changes archived later can bring lines back; one run of the deletion command removes them.
- Changes to the `user-questions` and `sidebar-backlog-task` specs and to the desktop tests that use the words "Verified by" or "check-specs" as sample text. They test rendering and title parsing of any text, and stay true.
- Changes to the `review-gate` requirement "Monitor needs the approved contract" and to the design-gate requirements on the approval request and the approved copy. Their text stays true; the build-gate requirement "The approved spec is pinned" now names the whole contract.
- Rewording scenarios beyond removing the check lines (TASK-305.18).
