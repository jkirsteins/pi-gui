# Design: review bar and blocking rules

## Review bar

The checks of this change prove:

- the design gate's result for a missing, blank and present review bar, and that the amendment form of the gate needs no bar;
- the fingerprint rules: the review bar counts, the rest of `design.md` and whitespace do not, and a change without a bar keeps today's fingerprint;
- the text of the approval summary;
- the `amend_contract` flow for a bar-only change, in a real git worktree with a fake model and a fake card;
- the exact wording of the three role prompts.

The checks leave out these accepted risks:

- How pi-gui draws the bar on the card. The tests check the card's message and tabs, not the rendered screen.
- Whether models follow the new rules. The prompt tests check the words, not agent behaviour.
- The re-approval card after a reopen showing the bar's diff. It uses the same function as the amendment card, which is tested.
- The monitor gate refusing a bar edit. It uses the same fingerprint function as the build gate, which is tested.

## Context

The lifecycle plugin is in `plugins/lifecycle/`. Today the approved contract of a Spec task is its delta specs:

- `folderFingerprint(dir)` in `src/gates.ts` hashes every `specs/**/spec.md` file, with whitespace squashed. The task state keeps the hash as `approvedSpec`.
- `buildToPr` and `monitorEntry` compare the current hash with `approvedSpec`.
- Each approval saves the spec texts to an approved copy in the task folder (`saveApprovedCopy` in `src/design-changes.ts`). `amend_contract` trusts the copy only when its hash equals `approvedSpec`. It then shows the changes since the copy (`designChanges`).

## Decisions

### 1. The review bar is a section of design.md

The bar is the text under `## Review bar` in the change's `design.md`, up to the next `## ` heading. One function reads it: `reviewBar(changeDir)` in `src/spec.ts`. A heading is a line with 0 to 3 spaces of indentation, then `##` and a space, outside a code fence. So a fenced example and an indented code line are never headings. The function drops leading and trailing blank lines and keeps every other line as written, so the approved copy reads back the same bar. It returns `undefined` when the file or the heading is missing, or when no text is under it. A blank bar is the same as no bar for the gate, the fingerprint, the cards and the approved copy (review fix round 1).

A separate file was the alternative. A section keeps the bar next to the design reasons it rests on, and needs no new file for the designer, the card or the archive.

### 2. The bar joins the fingerprint only when it exists

`folderFingerprint(dir)` adds the bar to the hash after the spec files, and only when `reviewBar(dir)` returns text. With no bar, the hash is exactly today's hash. The rest of `design.md` never counts, so the designer can still edit the design's reasons after approval.

This is the same detection as for the specs. The pr gate, the monitor gate and `amend_contract` all use this one function, so all three notice a bar edit with no further code.

### 3. The approved copy holds the bar

The approved copy gets a `design.md` that holds only `## Review bar`, a blank line and the bar. The fingerprint of the copy then equals `approvedSpec`, and `amend_contract` keeps trusting it.

`readSpecTexts` becomes `readContractTexts(root, change)`. Its keys are paths relative to the change folder: `specs/<capability>/spec.md` for each spec, and `design.md` for the bar when there is one. `saveApprovedCopy` writes each key at that path in the copy. The check that refuses a spec edited while the card is open compares these maps, so it covers the bar too.

### 4. The cards show the bar

- The approval summary (`designSummary` in `src/ask.ts`) shows the whole bar under "**Review bar**", between "What changes" and the acceptance criteria. The re-approval message ends with this summary, so it shows the bar too.
- `designChanges` compares the copy's bar with the current bar, ignoring whitespace. When they differ, it adds "**Review bar**" and a `diff` block to the message, and a "Review bar" group to the "Changes" tab. The amendment card and the re-approval card both use it.

### 5. Blocking rules are one block of text

The reviewer, the lead and the designer get the same seven lines, word for word. The prompt test compares them against one constant, so the three prompts cannot drift apart. The lead keeps its own next line, "For each NOTE, turn it into a backlog task and do not fix it here.", because only the lead files backlog tasks.

## Tasks in flight

- A task already past design is not affected. The design gate runs only on the step from design to build. Its approved fingerprint stays valid, because a change without a bar keeps today's hash (spike 2). `amend_contract` runs the script gate without the bar rule, so such a task can still amend its specs.
- A task that is still in design, or goes back to design, after this change ships needs a bar. The gate failure says what to add.
- A task approved by the old plugin with a `## Review bar` already in its `design.md` would see its hash change once the new plugin runs. No such task exists today (spike 4). This change is the only one, and the plugin that gates it is the installed app's, which does not change until a rebuild. If it does happen, the pr or monitor gate names `amend_contract`. The amendment then works: the old copy has no bar, so it is still trusted, and the card shows the bar as added.

## Spikes

All spikes ran in `/tmp/rb-spike/`, on a copy of `plugins/lifecycle` with the primary checkout's `node_modules`.

1. Baseline: the copy's suite passes, 397 tests.
2. Fingerprint formula: today's `folderFingerprint` equals SHA-256 over `specs/a/spec.md`, a newline, the squashed spec text and a newline. With the bar rule added, a change with a `design.md` but no `## Review bar` has the same hash. Result: true and true.
3. Gate rule and fixtures: adding the bar rule to `designToBuild` failed 17 tests whose fixtures have no `design.md`. One more test hung until a per-test timeout. A default `design.md` with a bar in `test/support/harness.ts` (written for `state.change`) and in `worktree()` of `test/gates.test.ts` cut this to 7. The 7 are the expected spots: the approved copy without the bar (fixed by decision 3), the size tests that assume no `design.md`, the monitor test whose archived folder has no `design.md`, and three tests that copy `test/fixtures/approval-change`, whose `design.md` has no bar. After decision 3, a bar in that fixture, a bar in the size test's `design.md`, and a copied `design.md` in the monitor test's archived folder, all 397 tests passed.
4. Approved copy with the bar: after saving the bar as `design.md` in the copy, and copying it in `snapshotApprovedCopy`, all amend and rework tests passed (11 of 11).
5. End to end in the copy: approve with a bar, edit `## Decisions` (hash unchanged), edit the bar (hash changed), then `amend_contract` and confirm. The amendment was recorded with the new hash. Its card said "No requirement or scenario changed", which decision 4 fixes.
6. `openspec archive x -y` (OpenSpec 2.3.0) moved `design.md` into `openspec/changes/archive/<date>-x/` byte for byte. So the monitor gate still finds the bar after the archive commit.
7. No change folder in any pi-gui worktree has a `## Review bar` section today.

## Left out

- The amendment model check does not get the bar's diff. Its checklist is about scenarios, and the user sees the diff on the card.
- The design checklist of the independent check is unchanged.
- The lead's Design section does not mention the bar. The card shows it.
- No size note: the change has 12 scenarios, which is at the threshold.
