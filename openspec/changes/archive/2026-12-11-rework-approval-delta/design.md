## Context

The lifecycle plugin asks the user to approve a design in `setStage()` in `plugins/lifecycle/extensions/lifecycle.ts`, in the branch `target === "build" && next.change`. On approval it stores only `approvedSpec`, a sha256 fingerprint of the spec files (`specFingerprint()` in `plugins/lifecycle/src/gates.ts`). Going back to discuss or design deletes `approvedSpec`. No copy of the approved text exists, so nothing can be compared.

The card has a title, a message and tabs. pi-gui draws only the tabs when a card has tabs: `QuestionCard` in `apps/desktop/src/features/extensions/question-card.tsx` shows the message only when there are no tabs. The terminal and the workflow board (`designApprovals()` in `apps/desktop/src/features/workflows/workflow-board.tsx`) show the message. So the reason and the changes must be in both the message and a tab.

The workflow board finds approval cards by `dialog.title.startsWith(DESIGN_APPROVAL_TITLE_PREFIX)` ("Approve design: ") and shows the rest of the title as the task name.

## Goals / Non-Goals

**Goals:**

- The lead must give a reason to reopen an approved spec, and the user sees it on the next card.
- The next card shows what changed since the last approval, per requirement and scenario, with colors.
- The first approval stays exactly as today.

**Non-Goals:**

- Plan tasks. A Plan task never gets `approvedSpec`, so none of this applies to it.
- Comparing proposal.md, design.md or tasks.md.
- Coloring the "Modified" and "Removed" badges of the Specs tab.
- Coloring the lines of a `diff` block. It is a plain code block.

## Spikes

1. **Round trip today.** A throwaway test in `/tmp/spike-rework` drove the real plugin with the fake `pi` used by `lifecycle-approval.test.ts`: design -> build (approve) -> design -> edit spec -> build (approve). Result: both cards had the title "Approve design: Greeting". `set_stage` with stage "design" and a `reason` ignored the reason. The state after going back had no `approvedSpec`. `git status` in the worktree did not list anything under `.pi/task/`, so a copy there stays out of git.
2. **The outline parser works on a copy.** `specOutline(dir)` reads `dir/specs`. Run on `.pi/task/approved/greeting` after copying the change's `specs` folder there, it returned the same items as for the change (title, SHALL text as `markdown`, scenarios as `details`). So the comparison can reuse `specOutline()` for both sides.
3. **Nested `diff` fences render.** With the app's `react-markdown` and `remark-gfm` (from the primary checkout's `node_modules`), the markdown in decision 5 rendered as one list. Each `diff` block stayed inside its list item, and the scenario items nested under their requirement item.
4. **Extra outline fields are dropped today.** `itemOf()` in `packages/pi-sdk-driver/src/confirm-tabs.ts` builds a new object with only `title`, `markdown`, `details` and `badge`, and details with only `title` and `markdown`. So a tone or a detail badge never reaches the renderer without a driver change. The main process passes host UI requests through unchanged (no field handling in `apps/desktop/electron/`).
5. **The build gate test does not pin the full text.** `plugins/lifecycle/test/gates.test.ts`, test "build fails when the spec changed after the design was approved" (line 189), asserts only `assert.match(r.failures.join("\n"), /changed after .*approved/i)`. This change leaves that text alone (decision 1), so the test is unaffected either way.
6. **Theme colors exist.** `apps/desktop/contracts/theme.ts` derives `--success-ink`, `--error-ink` and `--warning-ink` (status colors mixed toward the text color for contrast) and `--success`, `--error`, `--warning`, for light and dark themes. The CSS can use them directly.

## Decisions

### 1. The reason

- `TaskState` in `plugins/lifecycle/src/state.ts` gets `reworkReason?: string`, with the doc comment "Why the lead reopened the approved spec. Shown on the next approval card, cleared when the user approves." `readState()` reads it when it is a string.
- In `setStage()`, after the `closing`/`transitionError` block and before the `forward` computation, add:

  ```ts
  if (
    !closing &&
    (target === "discuss" || target === "design") &&
    current.approvedSpec !== undefined
  ) {
    const reason = typeof input.reason === "string" ? input.reason.trim() : "";
    if (!reason)
      return text(
        `The user approved this spec. Going back to ${target} needs a "reason": why the approved spec must change. The user sees it on the next approval card. The task state is unchanged.`,
      );
    next.reworkReason = reason;
  }
  ```

  A reason given at any other time is ignored, as today. A later move to design while the task is already in design keeps the stored reason, because `next` starts from `current`.

- In `switchTaskKind()`, drop `reworkReason` together with `change` and `approvedSpec` when it rebuilds the state.
- The `reason` parameter's description becomes: "Why the task ended without merging (required with an outcome), or why an approved spec is reopened (required with stage discuss or design after the user approved the design). The user sees the second kind on the next approval card."
- The failure text in `buildToPr()` in `gates.ts` does not change. When the lead follows it and calls `set_stage` with stage "design" without a reason, the refusal above tells it to add one. So the gate text needs no edit and no test.

### 2. The copy

- New module `plugins/lifecycle/src/design-changes.ts`.
- `approvedCopyDir(root: string, change: string): string` returns `join(taskDir(root), "approved", change)`. The copy's spec files are in its `specs` subfolder, so `specOutline(approvedCopyDir(root, change))` reads them.
- (Replaced by decision 10, review fix round 1.) The first version: `saveApprovedCopy(root: string, change: string): void` removed `join(taskDir(root), "approved")` with `rmSync(..., { recursive: true, force: true })`, then copies `join(changeDir(root, change), "specs")` to `join(approvedCopyDir(root, change), "specs")` with `cpSync(..., { recursive: true })`.
- (Replaced by decision 10.) The first version: `setStage()` called `saveApprovedCopy(root, next.change)` right after `writeState()`, only when this call approved a design. Use a local `let approvedChange: string | undefined`, set where `next.approvedSpec = fingerprint` is set. Writing after the state means a refused write (the "task changed while this call was running" check) leaves the old copy alone.
- On approval, also `delete next.reworkReason`.
- The copy lives in `.pi/task/`, which `keepOutOfGit()` already excludes. It is never committed.

### 3. Title

The re-approval title is `${DESIGN_APPROVAL_TITLE_PREFIX}${next.taskName} (changed since approval)`. It keeps the prefix, so the workflow board still lists it, and shows "<task> (changed since approval)" as the name. No desktop change is needed for that.

### 4. Outline types

- In `plugins/lifecycle/src/ask.ts`: `export type BadgeTone = "added" | "removed" | "changed";`. `DesignOutline` items get `badgeTone?: BadgeTone`. Details get `badge?: string` and `badgeTone?: BadgeTone`. `specOutline()` does not change.
- In `packages/session-driver/src/types.ts`: `export type HostUiBadgeTone = "added" | "removed" | "changed";`. `HostUiOutlineItem` gets `readonly badgeTone?: HostUiBadgeTone`. `HostUiOutlineDetail` gets `readonly badge?: string` and `readonly badgeTone?: HostUiBadgeTone`. Export `HostUiBadgeTone` from `packages/session-driver/src/index.ts`.
- In `confirm-tabs.ts`: a helper `toneOf(value: unknown): HostUiBadgeTone | undefined` returns the value when it is one of the three strings. `itemOf()` adds `badgeTone` only when `toneOf()` returns one. Details are checked by a new `detailOf()`: same rules as today for `title` and `markdown`, plus `badge` (absent, or a non-empty text, else the outline is malformed) and `badgeTone` (kept only when known). Never add a key with the value `undefined`.

### 5. The comparison

In `design-changes.ts`:

- `specChanges(approvedDir: string, changeDir: string): DesignOutline["groups"]`. Both arguments are folders holding `specs/`. It calls `specOutline()` on both.
- `same(a, b)` compares `a.replace(/\s+/g, " ").trim()` with the same of `b`.
- Groups (capabilities) match by `title`. Order: the current groups in their order, then groups found only in the copy, in the copy's order. Every output group has `markdown: ""`. A group with no changed item is left out.
- Items (requirements) match by `title` within a group. Order: current items in order, then items only in the copy.
  - Only in current: `{ title, badge: "Added", badgeTone: "added", markdown: <current markdown>, details: <every current scenario, each with badge "Added" and tone "added"> }`.
  - Only in the copy: the same with "Removed", `removed`, and the copy's text and scenarios.
  - In both: scenarios match by `title`. A scenario only in current is "Added" (current text). A scenario only in the copy is "Removed" (copy text). A scenario in both whose text is not `same` is "Changed", tone `changed`, with `diffBlock(old, new)` as its markdown. Order: current scenarios in order, then the removed ones. If the requirement's text is not `same`, or there is at least one such scenario, the item is `{ title, badge: "Changed", badgeTone: "changed", markdown: same ? "" : diffBlock(oldText, newText), details: <those scenarios> }`. Otherwise it is left out.
- `diffBlock(oldText: string, newText: string, indent = ""): string` makes a fenced code block with the info string `diff`. The fence is backticks, one more than the longest run of backticks in either text, and at least three. The body is a line diff: split both texts on `\n`, compute the longest common subsequence of lines, comparing lines with whitespace collapsed and trimmed. Output in order: a common line as `" " + newLine`, a line only in the old text as `"-" + oldLine`, a line only in the new text as `"+" + newLine`. Within one gap, removed lines come before added lines. Every line of the block, fences included, is prefixed with `indent`.

### 6. The markdown and the card

- The comparison first builds an internal tree, not exported: `interface Change { kind: "Added" | "Removed" | "Changed"; title: string; oldText?: string; newText?: string; scenarios: Change[] }` per requirement (scenarios use the same type with an empty `scenarios`), grouped as `{ title: string; items: Change[] }[]` by a function `compare(approvedDir, changeDir)`. `oldText` is set for Removed and Changed, `newText` for Added and Changed. Two functions render the tree: `toGroups()` gives the outline groups of decision 5, and `toMarkdown()` gives the markdown below. `specChanges(approvedDir, changeDir)` is `toGroups(compare(approvedDir, changeDir))`. `changesMarkdown(approvedDir, changeDir)` is `toMarkdown(compare(approvedDir, changeDir))`. Export `specChanges`, `changesMarkdown`, `approvedCopyDir`, `saveApprovedCopy` and `designChanges`.
- `toMarkdown()`. With no groups it returns `No requirement or scenario changed since you approved it.` Otherwise every part below is joined to the next by a blank line (`"\n\n"`), in this order, per group:
  - `**<group title>**`
  - per requirement: `- <kind> requirement: <title>`
  - for a Changed requirement whose text is not `same`: `diffBlock(oldText, newText, "  ")`
  - for a Changed requirement only, per scenario: `  - <kind> scenario: <title>`, and for a Changed scenario after it: `diffBlock(oldText, newText, "    ")`
  - Added and Removed requirements list no scenarios in the markdown.

  Example:

  ````md
  **greeting**

  - Changed requirement: Greeting

    ```diff
    -The system SHALL greet.
    +The system SHALL greet warmly.
    ```

    - Changed scenario: Known user

      ```diff
       - **WHEN** Ann opens the app
      -- **THEN** it says hello
      +- **THEN** it says hello, Ann
      ```

    - Added scenario: Unknown user

  - Removed requirement: Farewell
  ````

- `designChanges(root: string, change: string, reason: string | undefined): { message: string; tab: DesignTab } | undefined`. It returns `undefined` when `join(approvedCopyDir(root, change), "specs")` does not exist. Otherwise:
  - `head` is the parts below joined by `"\n\n"`: `**Why it changes**` and the reason (both left out when there is no reason), then `**What changed since you approved it**`, then the changes markdown.
  - `message` is `head + "\n\n" + designSummary(changeDir(root, change), change)`.
  - `tab` is `{ label: "Changes", markdown: head, outline }`. `outline.detailNoun` is `{ one: "scenario", other: "scenarios" }`. `outline.groups` is: `{ title: "Why it changes", markdown: reason, items: [] }` when there is a reason; then the change groups, or, when there are none, `{ title: "What changed", markdown: "No requirement or scenario changed since you approved it.", items: [] }`.
- In `setStage()`, in the design approval branch:

  ```ts
  const changes = designChanges(root, next.change, next.reworkReason);
  const tabs = designTabs(dir);
  const options = { signal, tabs: changes ? [changes.tab, ...tabs] : tabs };
  const approved = await ctx.ui.confirm(
    changes
      ? `${DESIGN_APPROVAL_TITLE_PREFIX}${next.taskName} (changed since approval)`
      : `${DESIGN_APPROVAL_TITLE_PREFIX}${next.taskName}`,
    changes ? changes.message : designSummary(dir, next.change),
    options,
  );
  ```

  Four tabs stay under the driver's limit of eight.

### 7. Colors

- `Badge` in `tab-outline.tsx` takes `{ badge?: string; badgeTone?: HostUiBadgeTone }` (an item or a detail). It renders nothing without `badge`. Its class is `tab-outline__badge`, plus `tab-outline__badge--<tone>` when a tone is set.
- Details show their badge after the title, inside the `h5`, in both layouts: `<h5>{detail.title} <Badge item={detail} /></h5>`.
- Only the badge is colored, not the row. That keeps the list readable and the selected-row style unchanged. CSS in `apps/desktop/src/styles/main.css`, after `.tab-outline__badge`:

  ```css
  .tab-outline__badge--added {
    background: color-mix(in srgb, var(--success) 14%, transparent);
    color: var(--success-ink);
  }
  .tab-outline__badge--removed {
    background: color-mix(in srgb, var(--error) 14%, transparent);
    color: var(--error-ink);
  }
  .tab-outline__badge--changed {
    background: color-mix(in srgb, var(--warning) 16%, transparent);
    color: var(--warning-ink);
  }
  ```

### 8. The lead prompt

`plugins/lifecycle/prompts/lead.md`, Review section, the bullet that starts "If the designer reports that a fix changes what a scenario says". Replace its sentence "Call `set_stage` with `stage: "design"` and tell the designer to change the contract." with: "Call `set_stage` with `stage: "design"` and a `reason` that tells the user why the approved contract must change; the user sees it on the next approval card. Then tell the designer to change the contract." The test "the lead gives a reason when it takes an approved spec back to design" in `plugins/lifecycle/test/prompts.test.ts` reads the Review section with the file's `section()` helper and asserts one line matches `/`set_stage`with`stage: "design"`and a`reason`.*approved contract.*next approval card/`.

### 9. The delta section (contract change)

The first version matched requirements by name only. A new entry under `## REMOVED Requirements` then showed as "Added" in green, the opposite of its meaning, and a move between sections did not show at all. A spike in `/tmp/spike-rework/sec` ran the committed `specChanges()` on a copy with "Moved" (ADDED) and "Kept" (REMOVED) and a current spec with "Moved" (MODIFIED) and "Dropped" (REMOVED). It returned "Dropped" as Added, "Kept" as Removed, and no "Moved". The same spike showed that `specOutline()` already gives each item the badge "Modified" under MODIFIED, "Removed" under REMOVED, and no badge under ADDED. A second spike rendered the note lines of the markdown below with the app's `react-markdown`: each note stays inside its list item.

Rules, in `compare()` in `plugins/lifecycle/src/design-changes.ts`. No export name, signature or path changes.

- `sectionOf(item)` returns `"REMOVED"` when `item.badge === "Removed"`, `"MODIFIED"` when `item.badge === "Modified"`, and `"ADDED"` otherwise.
- `Change` gets an optional `note?: string`.
- A requirement only in current, under ADDED or MODIFIED: "Added", as before.
- A requirement only in current, under REMOVED: "Removed", tone `removed`, `newText` its text, `note` `New under REMOVED: this change now deletes it.`, scenarios: each of its scenarios as "Removed" (normally none).
- A requirement only in the copy, under ADDED or MODIFIED: "Removed", as before.
- A requirement only in the copy, under REMOVED: "Changed", tone `changed`, `note` `No longer under REMOVED: this change no longer deletes it.`, no `oldText`, no `newText`, no scenarios. Label choice: this requirement now stays in the main spec, so neither green "Added" (nothing is added) nor red "Removed" (the opposite of what happens) fits. "Changed" with the note says exactly what changed.
- A requirement in both, with different sections: "Changed", tone `changed`, `note` `Moved from <old section> to <new section>.`, and the usual text and scenario comparison. It is "Changed" even when its text and scenarios are the same.
- A requirement in both, with the same section: as before.
- The same rules apply to the requirements of a capability that is only in the copy.
- Rendering, outline (`toGroups()`): the item's markdown is the note, then `"\n\n"`, then the markdown it had before (the text or the diff block). When that markdown is empty, the item's markdown is the note alone. Without a note nothing changes.
- Rendering, markdown (`toMarkdown()`): after the line `- <kind> requirement: <title>`, a requirement with a note gets the part `  <note>` (two spaces, so it stays in the list item). It comes before the diff block and the scenario lines. A "Removed" requirement with a note still lists no scenarios.

Example markdown:

````md
**greeting**

- Changed requirement: Reworded

  Moved from MODIFIED to ADDED.

  ```diff
  -The system SHALL greet.
  +The system SHALL greet warmly.
  ```

- Removed requirement: Dropped

  New under REMOVED: this change now deletes it.

- Changed requirement: Kept

  No longer under REMOVED: this change no longer deletes it.
````

### 10. Review fix round 1: removal syntax, a faithful copy, a safe save

The reviewer found four problems. Each was checked:

- `specOutline()` accepts only `## REMOVED Requirements` in upper case and `### Requirement:` headings. OpenSpec's own parser (`requirement-blocks.js` in `@fission-ai/openspec`) matches the section headings in any case, and under REMOVED it also accepts a bullet line ``- `### Requirement: X` ``. Both pass `openspec validate --strict`. So a `## Removed Requirements` entry counted as ADDED, and a bulleted removal was not seen at all.
- `specFingerprint()` hashes only files that hold a non-REMOVED requirement. An edit to a REMOVED-only file while the card was open went unnoticed, and the copy saved after the card held text the user never saw.
- The copy was saved after `writeState()`, and `rmSync` of the old copy ran first. A failed save left the task in build without a reason and without any copy. Spike: `rmSync` with `recursive` and `force` on a folder that holds a `0o500` subfolder with a file throws `ENOTEMPTY` on macOS.
- `cpSync` keeps a symbolic link as a link. Spike: `cpSync` of a link gave a link; `writeFileSync(dest, readFileSync(link, "utf8"))` gave a plain file. So the "approved" copy followed later edits of the link's target.

Rules:

- `specOutline()` in `plugins/lifecycle/src/ask.ts` matches section headings with `/^##\s+(ADDED|MODIFIED|REMOVED)\s+Requirements(?:[ \t]+#+)?\s*$/i` (section in upper case) and requirement headings with `/^###\s*Requirement:\s*(.*?)\s*$/i`. Under REMOVED, a line matching ``/^\s*[-*+]\s*`?###\s*Requirement:\s*(.+?)`?\s*$/i`` outside a code fence is a requirement with the badge "Removed", no text and no details. The comparison reads sections from these badges, so it needs no change.
- New export `readSpecTexts(root: string, change: string): Map<string, string>` in `design-changes.ts`: every `spec.md` under the change's `specs` folder, sorted, keyed by its path relative to that folder, with its text read through any link.
- (Publishing replaced by decision 11.) `saveApprovedCopy(root: string, change: string, texts: Map<string, string> = readSpecTexts(root, change)): void` writes each text as a plain file into `.pi/task/approved-next/<change>/specs/<key>`, after removing any old `approved-next`. Only when every write succeeded does it remove `.pi/task/approved/` and rename `approved-next` to `approved`. The final path does not change.
- (Refined by decision 11: the texts come from one snapshot.) `setStage()` reads `readSpecTexts()` right after the fingerprint, before the card. After the card it reads them again. When they differ, it refuses with the existing text "The specs changed while the design was being approved. Stage stays <stage>. Call set_stage again." The fingerprint check is replaced by this check, because the texts cover every spec file. `approvedSpec` is still the fingerprint.
- `setStage()` calls `saveApprovedCopy(root, change, shownTexts)` after the "task changed while this call was running" check and before `writeState()`. When it throws, the call writes nothing and returns "The approved copy of the specs could not be saved: <error message>. Nothing was written. Stage stays <stage>. Fix the cause and call set_stage again; the user is asked again."
- No export is renamed. `saveApprovedCopy` only gains an optional parameter. "Faster review fix rounds" (TASK-305.1) uses these names.

### 11. Review fix round 2: one reading, publish by rename

The reviewer's second pass found three more ways for the copy to differ from what the user saw, or to break:

- The texts were read before the async design check, but the card read the live files afterwards. An edit during the check that was put back during the card saved text the card never showed.
- Publishing removed the old copy with a recursive delete. Spike in `/tmp/spike-rework/pub` on macOS: `rmSync(..., { recursive: true, force: true })` on a folder holding a `0o500` subfolder with a file deletes the other entries first and then throws `ENOTEMPTY`. `renameSync` of the same folder succeeds. So a delete can leave half a copy, and a rename cannot.
- The copy was published before `writeState()`. When the state write failed, the task stayed in design but the copy was already the new one.
- `specOutline()` dispatched headings with `startsWith("## ")`, so `##\tRemoved Requirements` never reached the section regex. Checked: `"##\tRemoved Requirements".startsWith("## ")` is false; the regex accepts it.

Rules:

- New export `snapshotChange(root: string, change: string): string` in `design-changes.ts`. It makes a temp folder with `mkdtempSync(join(tmpdir(), "pi-lifecycle-shown-"))`, and writes every `.md` file of the change, read through any link, as a plain file at the same relative path under `<snapshot>/openspec/changes/<change>/`. So `changeDir(snapshot, change)` is the change as read once.
- `designChanges(root, change, reason, current = changeDir(root, change))` gains the optional `current`. It compares `approvedCopyDir(root, change)` with `current` and summarizes `current`.
- `setStage()` takes the snapshot first. The fingerprint (`specFingerprint(snapshot, change)`), the texts to save (`readSpecTexts(snapshot, change)`), the design check (`readTree(changeDir(snapshot, change), snapshot)`, same relative paths as before), and the card (`designChanges(..., shownDir)`, `designTabs(shownDir)`, `designSummary(shownDir, change)`) all read it. After the confirm, the live texts are compared with the snapshot texts, as in decision 10. The snapshot is removed in a `finally`.
- `saveApprovedCopy(root, change, texts?)` keeps its signature and publishes by rename. With `next = .pi/task/approved-next`, `target = .pi/task/approved`, `prev = .pi/task/approved-prev`: (1) remove `next` and write the texts into it; (2) remove `prev`; (3) rename `target` to `prev` when it exists; (4) rename `next` to `target`, and on error rename `prev` back and rethrow. An error in steps 1 to 3 leaves `target` untouched. A locked file in the old copy no longer blocks an approval, because the old copy is renamed, not deleted. It is deleted at the start of the next save, and if that fails the save refuses before it touches `target`.
- New export `restoreApprovedCopy(root: string): void` undoes the last save: it moves `target` to `next` and `prev` back to `target`. `setStage()` calls it when `writeState()` throws after a save, and replies "The task state could not be written: <error>. The earlier approved copy was put back. Stage stays <stage>. ...".
- `specOutline()` dispatches headings with `/^#[ \t]/`, `/^##[ \t]/` and `/^##[ \t]+Purpose\s*$/i`.
- No export is renamed and no signature breaks. TASK-305.1 keeps working.

## Risks / Trade-offs

- [The copy is a plain folder agents could edit] -> Nobody has a reason to. The edit guard already lets only the plugin write the task state. Protecting the copy would be a guard nobody asked for.
- [Changes outside requirements, such as Purpose text or a RENAMED section, are not shown] -> Accepted. The card then says no requirement or scenario changed, which is true.
- [A requirement outside any ADDED, MODIFIED or REMOVED heading counts as ADDED] -> Accepted. `openspec validate --strict` refuses such a delta spec, so it does not reach an approval card.
- [A long change makes the message long] -> The message is the fallback for the terminal and the workflow board. pi-gui's card shows the tabs, where the outline folds the scenarios.
