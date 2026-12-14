# Tasks

Read design.md first. It fixes the names, files, types and rules used below.

**Running checks inside a pi thread.** The thread inherits variables that make the app and the driver think they run inside a pi runtime process. The driver and e2e Verified-by commands start with an `env -u ...` prefix for that. Run every Verified-by command exactly as written, from the worktree root. The worktree needs `pnpm install` once before the driver, unit and e2e checks.

Write each test first, run it, and see it fail before you change the code. Commit and push after each scenario passes. Commit the change folder `openspec/changes/rich-approval-change-view/` with the first scenario.

## 1. Plugin: changed texts carry their old and new text

- [x] 1.1 In `plugins/lifecycle/test/design-changes.test.ts`, write the test "changed texts carry their old and new text beside the diff block". Build a task root as the test "a reopened spec without requirement or scenario changes says so" does, with an approved copy and a current change for the capability "greeting", and a `design.md` in each with a `## Review bar` section ("Logic only." in the copy, "Logic and rendering." now). Requirements: "Wording" under ADDED with a new SHALL text; "Cases" under ADDED with the same SHALL text, its scenario "Edited" with a new THEN line, and a new scenario "New"; "Reworded" under `## MODIFIED Requirements` in the copy and under `## ADDED Requirements` now, with a new SHALL text. Call `designChanges(root, "greeting", "x")`. Assert every line of the scenario "Old and new texts beside the diff blocks": exact `change` objects with `assert.deepEqual`, `"change" in item` false for "Cases" and the detail "New", "Wording" `markdown` still starting with a `diff` fence, and the message lines.
- [x] 1.2 Add `TextChange` and the `change` fields to `DesignOutline` in `plugins/lifecycle/src/ask.ts` (design.md decision 1). Implement decision 2 in `design-changes.ts`. Make 1.1 pass with its Verified-by command. Run `node --test plugins/lifecycle/test/design-changes.test.ts plugins/lifecycle/test/lifecycle-rework.test.ts plugins/lifecycle/test/lifecycle-amend.test.ts` and check that every test passes.

## 2. Plugin: text outside requirements is listed

- [x] 2.1 In `plugins/lifecycle/test/design-changes.test.ts`, write the test "an edit to a capability's text outside requirements is listed". The copy's and the current spec of "greeting" start with `## Purpose` and the paragraph "Greets people." (copy) or "Greets people warmly." (current), then the same `## ADDED Requirements`. Call `designChanges()` and assert every line of the scenario "Only the Purpose paragraph changed". For its last line, import `amendmentChanges` from `../src/amend.ts` and call `amendmentChanges(root, "greeting", <the change folder>)`; assert that in `gateText` the line "- Changed text outside requirements" comes right after "**greeting**" (with the blank line that joins them) and is followed by the `diff` block.
- [x] 2.2 Implement design.md decision 3 in `design-changes.ts` and in `amendmentChanges()` in `amend.ts`. Make 2.1 pass. Rerun the three test files of 1.2.

## 3. Plugin: the Plan amendment card's Changes tab

- [x] 3.1 In `plugins/lifecycle/test/lifecycle-amend.test.ts`, write the test "a Plan task amendment card carries the plan change as a Changes tab". Follow the test "a Plan task amendment shows only the plan diff" for the setup, without its refused first call: approve the plan with `set_stage` build, set the stage to review, edit the plan file the same way, and call `amend_contract` with the reason "Shard the files". Read the card from `h.asked` and assert every line of the scenario "The plan change as a Changes tab" on `card.options.tabs`.
- [x] 3.2 Implement design.md decision 4. Make 3.1 pass. Check that "a Plan task amendment shows only the plan diff" still passes.

## 4. Driver: a text change reaches the question

- [x] 4.1 In `packages/pi-sdk-driver/test/confirm-tabs.test.mts`, write the test "a text change reaches the question and a malformed one is dropped alone", with the file's `setup()` and `ask()`, like "a badge tone reaches the question and an unknown tone is dropped alone". The group's `change` is `{ before: "", after: "Greets people." }`. Assert every line of the scenario "A change reaches the question and a malformed one is dropped alone", including `"change" in item` and `"change" in detail` being false in the second question.
- [x] 4.2 Implement design.md decisions 1 (driver types and export) and 5. Make 4.1 pass with its Verified-by command. Check that the other tests in that file still pass.

## 5. Desktop: the row model

- [x] 5.1 Run `pnpm add --filter @pi-gui/desktop unified@11.0.5 remark-parse@11.0.0` (design.md decision 10). Check with `git diff --stat` that only `apps/desktop/package.json` and `pnpm-lock.yaml` changed.
- [x] 5.2 Create `apps/desktop/tests/unit/text-change.spec.ts` with the test "a long text folds unchanged rows and changes a code block and a table as whole rows". Build the two texts of the scenario "A long plan with a changed line, a changed code block and a changed table" in the test, call `textChangeRows(before, after)` and assert the rows with `expect(...).toEqual(...)`: their kinds, the `text` of the three folded rows, the step numbers of the unchanged rows, the old and the new code block sources, the old and the new table sources (three lines each, joined with `\n`), and the three parts of the changed row for step 15 (atom texts joined with spaces, per part).
- [x] 5.3 Create `apps/desktop/src/features/extensions/text-change.ts` as in design.md decision 6. Make 5.2 pass with its Verified-by command.

## 6. Desktop: the rendered rows and the source toggle

- [x] 6.1 Create `apps/desktop/tests/core/approval-change-view.spec.ts`. Copy the helpers `selectedSessionRef`, `ask` and `launchWithThread` from `apps/desktop/tests/core/approval-spec-layout.spec.ts`. Write the test "a changed step and an added step show as rendered rows with marked words" for the scenario "A changed step and an added step". Ask a confirm with two tabs, "Changes" and then "Proposal" (markdown "Proposal text", no outline). The "Changes" outline: group "greeting" (markdown ""), item "Cases" (badge "Changed", tone `changed`, the item `change` from the scenario, and as `markdown` the note, a blank line and the `diff` block that `diffBlock()` would make for its texts), with one detail "Edited" (badge "Changed", the detail `change` from the scenario, and as `markdown` its `diff` block). Open it with "Expand all". Locate rows with `[data-row]` inside the item and inside the detail. Check the `del` and `ins` styles with `getComputedStyle(el).textDecorationLine` and `getComputedStyle(el).backgroundColor`; transparent is `rgba(0, 0, 0, 0)`. Check the tab panel's `innerText` for `**`, backticks and lines that start with `+` or `-`. After the toggle checks, click the "Proposal" tab and check that the card has no button "Source diff".
- [x] 6.2 Implement design.md decisions 7 and 8 (`text-change-view.tsx`, `EntryText`, `hasTextChange`, the toggle, the CSS). Make 6.1 pass with its Verified-by command.
- [x] 6.3 In the same file, write the test "a long identifier in a changed row wraps inside the card" for the scenario "Long identifiers wrap inside the card". Set the window to 640 by 800 and close the sidebar drawer as "a narrow card shows folded scenarios even with two panes chosen" does. Check that the row's `code` element has more than one `getClientRects()` entry; that `scrollWidth <= clientWidth` for the row and the tab panel; and that a `Range` over each word "approval" in the row has exactly one client rect. Make it pass.

## 7. Desktop: two panes open on the first entry

- [x] 7.1 In `apps/desktop/tests/core/approval-spec-layout.spec.ts`, write the test "two panes open a Changes tab on its reason and show its rows" for the scenario "A Changes tab opens on its reason and shows its rows". The item "Hello" has the `change` from the scenario and its `diff` block as `markdown`. Check that option 0 is "Why it changes" with aria-selected "true", and that the region beside the list contains "Review found a missing case". Then click the option "Hello" and check the `[data-row="changed"]` row in the region and its `del` and `ins` texts.
- [x] 7.2 Implement design.md decision 9. Make 7.1 pass. Run the whole file `approval-spec-layout.spec.ts` with the e2e runner prefix and check that every test passes.

## 8. Close

- [x] 8.1 Run `pnpm typecheck`, `pnpm lint` and `pnpm format:check`, and fix what they report.
- [x] 8.2 Run every Verified-by command of this change once more, as written.
