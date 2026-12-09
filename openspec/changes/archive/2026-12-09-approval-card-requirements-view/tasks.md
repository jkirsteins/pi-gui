# Tasks

Read design.md first. It fixes the types, names, file locations and rules used below.

**Running checks inside a pi thread.** The thread inherits variables that make the app and the driver think they run inside a pi runtime process. The catalog then refuses writes, no workspace loads, and the tests fail with "The catalog may only be written by Electron's main process". Unset them for every e2e and driver check, for example:

```sh
env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE \
  PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background \
  pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/approval-spec-layout.spec.ts -g "<name>"
```

The gate runs every Verified-by command with the lead's environment, which has these variables set. So each e2e scenario command in the specs already starts with this `env -u ...` prefix. Run them exactly as written. Commit and push after each scenario passes.

## 1. Outline on a confirmation tab

- [x] 1.1 Add `HostUiOutline`, `HostUiOutlineGroup`, `HostUiOutlineItem`, `HostUiOutlineDetail` and the optional `outline` on `HostUiTab` in `packages/session-driver/src/types.ts`, as in design.md decision 1. Export the new types from `packages/session-driver/src/index.ts`. Verify with `pnpm --filter @pi-gui/session-driver run build`.
- [x] 1.2 Write the test "an outline on a tab reaches the question and a malformed outline is dropped alone" in `packages/pi-sdk-driver/test/confirm-tabs.test.mts`, using the file's `setup()` and `ask()`. Cases: two tabs where the first has a well-formed outline (two groups, one item with a badge, one detail) -> `request.tabs` deep-equals the input; then the outline with an empty group title, with an item that has no `details` key, and an outline that is the string `"x"` -> both tabs keep label and markdown and `"outline" in tab` is false for both. Run it and see it fail.
- [x] 1.3 In `packages/pi-sdk-driver/src/confirm-tabs.ts`, add `outlineOf(value: unknown): HostUiOutline | undefined` with the shape rules of design.md decision 2. It returns a fresh copy with only the known fields. In `confirmTabs()`, add `outline` to a tab only when `outlineOf` returns one. Never add an `outline: undefined` key. Verify that the 1.2 test and the two existing tests in that file pass with `pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/confirm-tabs.test.mts "<name>"`.

## 2. The plugin sends the outline

- [x] 2.1 Write the test "the Specs tab outlines each capability's requirements and scenarios without the spec headings" in `plugins/lifecycle/test/ask.test.ts`, with the file's `change()` helper. Fixture: `specs/farewell/spec.md` with `# Spec Delta`, `## Purpose` and one line of purpose text, `## ADDED Requirements` with one requirement and two scenarios (WHEN, THEN, Verified by lines), and `## MODIFIED Requirements` with one requirement and one scenario; `specs/greeting/spec.md` with `## REMOVED Requirements` and one requirement with `**Reason**` and `**Migration**` lines, followed by `## RENAMED Requirements` with the lines ``- FROM: `### Requirement: Old greeting` `` and ``- TO: `### Requirement: New greeting` ``. The "greeting" group's text must equal that RENAMED heading and its two lines. Assert every point of the design-gate scenario, including that the Specs tab's markdown is unchanged. Run it and see it fail.
- [x] 2.2 Add `specOutline(changeDir)` to `plugins/lifecycle/src/ask.ts` with the rules in design.md decision 3, and set `outline: specOutline(changeDir)` on the Specs tab in `designTabs()`. The plugin has no dependency on `@pi-gui/session-driver` and must not get one, so declare `DesignOutline` in `ask.ts` with the same shape as `HostUiOutline`, and widen the local `DesignTab` interface with `outline?: DesignOutline`. Verify with `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "the Specs tab outlines each capability's requirements and scenarios without the spec headings"`, and that the whole of `plugins/lifecycle/test/ask.test.ts`, `lifecycle-approval.test.ts` and `lifecycle-switch-task-kind.test.ts` still pass.

## 3. Folded layout

- [x] 3.1 Create `apps/desktop/tests/core/approval-spec-layout.spec.ts`. Copy the `ask()` and `selectedSessionRef()` helpers from `tests/core/question-cards.spec.ts`. Add one fixture outline used by every test: group "greeting" with text "Greets people." and items "Hello" (text "The system SHALL say hello.", details "Known user" and "Unknown user", each with WHEN and THEN text) and "Goodbye" (badge "Modified", text "The system SHALL say goodbye.", one detail "Leaving"); group "farewell" with text "" and item "Wave" (badge "Removed", text "Reason: no longer needed.", no details). The confirmation has tabs "Proposal" (markdown) and "Specs (3 scenarios)" (markdown plus this outline). Add a helper `setSpecLayout(window, layout)` that writes `localStorage["pi-gui:approval-spec-layout"]`.
- [x] 3.2 Write the test "an outlined tab folds its scenarios and opens them in place" for the scenario "Scenario: Scenarios are folded and open in place". Run it and see it fail.
- [x] 3.3 Create `apps/desktop/src/features/extensions/tab-outline.tsx` with `FoldedOutline` as in design.md decision 6, and `OutlinedTab`, which for now always renders `FoldedOutline`. In `QuestionTabs` (`question-card.tsx`), render `OutlinedTab` for a tab with `outline`, and `MessageMarkdown` otherwise. Add the `.tab-outline*` styles to `apps/desktop/src/styles/main.css`, including `h5` sizing inside `.question-card__body` (1em, same weight as `h4`). Verify that the 3.2 test passes, and that `tests/core/question-cards.spec.ts` and `tests/core/long-dialogs.spec.ts` still pass.

## 4. Two-pane layout

- [x] 4.1 Create `apps/desktop/src/features/extensions/spec-layout-preference.ts` as in design.md decision 4.
- [x] 4.2 Write the tests "two panes list the requirements and show the selected one beside the list" and "a narrow card shows folded scenarios even with two panes chosen" in `approval-spec-layout.spec.ts`, for the two scenarios of "An outlined tab can show two panes". Call `setSpecLayout(window, "outline")` before the confirmation is asked. For the narrow test, call `harness.electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(640, 800))` before asking. Run them and see them fail.
- [x] 4.3 Add `OutlinePanes` to `tab-outline.tsx` as in design.md decision 7. Make `OutlinedTab` read `useSpecLayout()`, measure the body width with a `ResizeObserver` (design.md decision 8), and render `OutlinePanes` only for `"outline"` at a width of 640 or more. Give the body the class `question-card__body--panes` while `OutlinePanes` shows, with the fixed height from decision 7. Verify that both 4.2 tests and the 3.2 test pass.

## 5. Experimental setting

- [x] 5.1 Write the test "the spec layout setting defaults to folded, switches to two panes and survives a restart" in `approval-spec-layout.spec.ts`. Launch with one `makeUserDataDir()` profile, close, and launch again with the same profile, as `tests/core/settings-language.spec.ts` does. Open Settings the same way that file does, click the nav button "Experimental features", and check `aria-pressed` on the "Folded scenarios" and "Two panes" buttons. Go back to the thread, then ask the confirmation and open its Specs tab to check the layout. Run it and see it fail.
- [x] 5.2 Add the section, the page component, the English copy in `apps/desktop/src/i18n/messages/en.ts`, the `SettingsView` branch for `section === "experimental"`, and the palette entry, all as in design.md decision 5. Verify that the 5.1 test passes, and that `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/renderer-copy.spec.ts apps/desktop/tests/unit/i18n.spec.ts` passes.

## 6. Integration

- [x] 6.1 Run `pnpm check` from the repository root and fix what it reports.
- [x] 6.2 Run the whole of `apps/desktop/tests/core/approval-spec-layout.spec.ts`, `question-cards.spec.ts` and `long-dialogs.spec.ts` once more.
- [x] 6.3 Look at the real Electron surface: with a temporary local Playwright script (not committed), take screenshots of an outlined Specs tab built from `designTabs()` on `openspec/changes/archive/2026-12-09-pi-runtime-process`, in both layouts, in light and dark themes, at 1480x980. Check them by eye against `/tmp/approval-card-poc/screenshots/A-1-collapsed-dense.png` and `B-2-other-selected-dense.png`, and report what you saw.

## Review fix round 1

Run every e2e and driver command below with the `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE` prefix from the top of this file. "E2E" below means `env -u ... PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/approval-spec-layout.spec.ts -g "<name>"`. No spec scenario changes in this round. design.md decisions 3 and 7 are already updated to match.

- [x] R1.1 Indented code fences. In `plugins/lifecycle/test/ask.test.ts`, add the test "a heading inside an indented code fence stays in the group text". Write the fixture `specs/example/spec.md` with `change()`, as these lines joined by `"\n"` (the two fence lines start with three spaces):

  ````text
  # Spec Delta

  ## Purpose

  Shows a Markdown example:

     ```markdown
  ## Purpose
     ```

  ## ADDED Requirements

  ### Requirement: Real requirement

  The system SHALL work.

  #### Scenario: Real scenario

  - **WHEN** asked
  - **THEN** it works
  - **Verified by:** `true`
  ````

  Assert that `specOutline(dir).groups[0].markdown` equals exactly these five lines ("Shows a Markdown example:", a blank line, the opening fence line with its three spaces, "## Purpose", and the closing fence line with its three spaces), and that `groups[0].items` has one item titled "Real requirement". It fails today because the indented fence is not seen and the inner "## Purpose" line is dropped. Fix: in `specOutline()` in `plugins/lifecycle/src/ask.ts`, add `{0,3}` spaces in front of the fence pattern, so the test regex becomes:

  ````ts
  /^ {0,3}(```|~~~)/;
  ````

  Verify: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "a heading inside an indented code fence stays in the group text"`, then `node --test plugins/lifecycle/test/ask.test.ts`.

- [x] R1.2 Two panes: a group without items can be selected, every option shows its count, and a new selection starts at the top. All edits are in `OutlinePanes` in `apps/desktop/src/features/extensions/tab-outline.tsx`, as in design.md decision 7.
  - Entries: build `entries` like this, and type `item` as `HostUiOutlineItem | undefined`:

    ```ts
    const entries = outline.groups.flatMap((group, g) =>
      group.items.length
        ? group.items.map((item, i) => ({ group, item, key: g + "." + i }))
        : [{ group, item: undefined, key: String(g) }],
    );
    ```

  - Initial selection: `useState(() => Math.max(0, entries.findIndex((entry) => entry.item)))`.
  - List: for a group with items, keep today's `role="group"` wrapper with its label and its options. For a group without items, render no wrapper and no label. Render one `role="option"` directly inside the list box, with the same `aria-selected`, `id`, `onClick`, `onKeyDown`, `tabIndex` and class as other options, and as content only `<span className="tab-outline__option-title">{group.title}</span>`. Keep one running option index across both kinds, so keyboard order is list order.
  - Count: in an item option, always render the `tab-outline__option-count` span with `countLabel(outline, item.details.length)`. Remove the `item.details.length ?` condition there. Leave the folded layout as it is.
  - Region: add `key={selected}` to the `role="region"` element, so it remounts with `scrollTop` 0 on each selection. When `current.item` is undefined, render inside the region only an `h4` with `id={`${baseId}-title-${selected}`}` holding `current.group.title`, and the group text with `MessageMarkdown` in the `tab-outline__group-text` wrapper when it is non-empty. Otherwise render today's content.
  - Test: in `apps/desktop/tests/core/approval-spec-layout.spec.ts`, add the test "two panes show a capability without requirements and start each selection at the top". Launch with `launchWithThread("outline")` and set the window to 1480x980 as the two-pane test does. Ask a confirmation (requestId "approve-panes-extra") with tabs "Proposal" and "Specs" whose outline has two groups: "long" with markdown "" and two items "First" and "Second", each with no details and a markdown of 60 paragraphs `"<title> body line <n>"` joined by `"\n\n"`; and "renamed" with markdown `"## RENAMED Requirements\n\n- FROM: Old name\n- TO: New name"` and no items. Open the Specs tab. Assert: the list box has exactly 3 options; the option "First" is selected and contains "0 scenarios"; `list.getByRole("group", { name: "renamed" })` has count 0. Set the region's `scrollTop` to 500 with `evaluate` and read it back as 500. Click the option "Second": the region contains "Second body line 1" and its `scrollTop` is 0. Click the option "renamed": the region shows a level 4 heading "renamed" and contains "FROM: Old name" and "TO: New name". It fails today on the count, on `scrollTop` and on the missing option. Verify with E2E for this name, and that "two panes list the requirements and show the selected one beside the list" still passes after R1.5.
- [x] R1.3 Driver test matches scenario 2. In `packages/pi-sdk-driver/test/confirm-tabs.test.mts`, test "an outline on a tab reaches the question and a malformed outline is dropped alone": make the outline-bearing tab the first tab, so `tabs` is `[{ label: "Specs", markdown: "# greeting", outline }, { label: "Proposal", markdown: "Text" }]`, and ask each malformed case with `[{ label: "Specs", markdown: "# greeting", outline: bad }, { label: "Proposal", markdown: "Text" }]`. Replace the four assertions in the loop with one: `assert.deepEqual(request.tabs, [{ label: "Specs", markdown: "# greeting" }, { label: "Proposal", markdown: "Text" }], name)`. This checks both tabs' labels and markdown and that neither has an `outline` key. Verify: `env -u ... sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/confirm-tabs.test.mts "an outline on a tab reaches the question and a malformed outline is dropped alone"'`.
- [x] R1.4 Design-gate test checks the whole markdown and both scenarios. In `plugins/lifecycle/test/ask.test.ts`, test "the Specs tab outlines each capability's requirements and scenarios without the spec headings": store the two fixture texts in `const farewellSpec` and `const greetingSpec` before calling `change()`. Replace `assert.match(specs.markdown, /^# farewell\n\n# Spec Delta/)` with `assert.equal(specs.markdown, `# farewell\n\n${farewellSpec.trimEnd()}\n\n# greeting\n\n${greetingSpec.trimEnd()}`)`. Replace the two details assertions (titles, then the first detail's markdown) with one `assert.deepEqual(farewell!.items[0]!.details, [{ title: "Leaving", markdown: "- **WHEN** the user leaves\n- **THEN** it waves\n- **Verified by:** `true`" }, { title: "Staying", markdown: "- **WHEN** the user stays\n- **THEN** it does not wave\n- **Verified by:** `true`" }])`. Verify: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "the Specs tab outlines each capability's requirements and scenarios without the spec headings"`.
- [x] R1.5 E2E tests check every clause of their scenarios. All edits in `apps/desktop/tests/core/approval-spec-layout.spec.ts`. Add near the fixture: `const itemTexts = ["The system SHALL say hello.", "The system SHALL say goodbye.", "Reason: no longer needed."]` and `const detailTexts = ["WHEN the user is known", "WHEN the user is unknown", "WHEN the user leaves"]`, and a helper `expectTexts(scope: Locator, texts: readonly string[], visible: boolean)` that runs `expect(scope.getByText(text)).toBeVisible()` or `.toBeHidden()` for each text.
  - Folded test "an outlined tab folds its scenarios and opens them in place": after the badge checks, call `expectTexts(panel, itemTexts, true)` and `expectTexts(panel, detailTexts, false)`. After clicking "2 scenarios": `expectTexts(panel, detailTexts.slice(0, 2), true)` and `expectTexts(panel, detailTexts.slice(2), false)`. After Enter: `expectTexts(panel, detailTexts, false)`. After "Expand all": `expectTexts(panel, detailTexts, true)`. Remove the single-text checks these replace. Verify with E2E for this name.
  - Two-pane test "two panes list the requirements and show the selected one beside the list": replace the option checks from `toHaveCount(3)` to the two `group` visibility checks with `await expect(options).toHaveCount(3)`, `await expect(list.getByRole("group", { name: "greeting" }).getByRole("option")).toHaveText([/^Hello.*2 scenarios$/, /^Goodbye.*Modified.*1 scenario$/])` and `await expect(list.getByRole("group", { name: "farewell" }).getByRole("option")).toHaveText([/^Wave.*Removed.*0 scenarios$/])`. For the first selection add `await expect(detail).toContainText("greeting")` and `await expect(detail).toContainText("Unknown user")`. Add a beside check: read `list.boundingBox()` and `detail.boundingBox()`, and expect `detailBox.x >= listBox.x + listBox.width - 1`, `detailBox.y < listBox.y + listBox.height` and `listBox.y < detailBox.y + detailBox.height`. After `options.nth(2).click()`, add `await expect(options.nth(2)).toBeFocused()`, then replace `options.nth(2).press("ArrowUp")` with `window.keyboard.press("ArrowUp")`. Verify with E2E for this name, after R1.2.
  - Narrow test "a narrow card shows folded scenarios even with two panes chosen": replace the "2 scenarios" check and the single hidden check with: the buttons "2 scenarios" and "1 scenario" (`exact: true`) are visible, and `expectTexts(panel, detailTexts, false)`. Keep the list box count 0 check. Verify with E2E for this name.
- [x] R1.6 design.md Prettier. Done by the designer: `pnpm exec prettier --write openspec/changes/approval-card-requirements-view/design.md` added the three blank lines, and `pnpm exec prettier --check openspec/changes/approval-card-requirements-view/` passes. The implementer commits it with this round.
- [x] R1.7 Run `pnpm check` from the repository root, and the whole of `approval-spec-layout.spec.ts` with the E2E prefix. Commit and push.

Refuted findings: none.

## Review fix round 2

No spec scenario changes in this round. design.md decision 3 is already updated to match.

- [x] R2.1 A fence closes only on a matching marker. Today `specOutline()` in `plugins/lifecycle/src/ask.ts` toggles a boolean on any line that starts with up to three spaces and three backticks or tildes. So a shorter or different fence inside an open fence ends it early, and a heading inside the example is dropped. Use the CommonMark rule instead: a fence opens on up to three spaces and then three or more backticks or three or more tildes; it closes only on a line with up to three spaces, the same character repeated at least as many times as the opener, and nothing but spaces or tabs after it.

  Test first. In `plugins/lifecycle/test/ask.test.ts`, add the test "a fence closes only on a marker of the same kind and length". For each of the two examples below, write `specs/example/spec.md` with `change()` as these lines joined by `"\n"`, where "(blank)" is an empty line: `# Spec Delta`, (blank), `## Purpose`, (blank), `Shows:`, (blank), the example lines, (blank), `## ADDED Requirements`, (blank), `### Requirement: Real`, (blank), `The system SHALL work.`, (blank). Assert that `specOutline(dir).groups[0].markdown` equals `"Shows:\n\n"` followed by the example lines joined by `"\n"`, and that `groups[0].items` has one item titled "Real".

  Example 1, a four-backtick block holding an indented three-backtick example (lines 2 and 4 start with three spaces):

  `````text
  ````markdown
     ```markdown
  ## Purpose
     ```
  ````
  `````

  Example 2, a three-backtick block whose second fence line has an info string, so it does not close the block:

  ````text
  ```
  ``` x
  ## Purpose
  ```
  ````

  It fails today: in example 1 the inner three-backtick line closes the four-backtick block, and in example 2 the line with " x" closes the block. In both, the next `## Purpose` line is read as a heading and dropped. I ran the same two examples against the current head and got the assertion failure; the reviewer's `node /tmp/pi-pr60-review.XYn6hZ/nested-fence.mjs` also exits 1.

  Fix, in `specOutline()`: replace `let fence = false;` with `let fence: string | undefined;` (the opening marker while a fence is open). Replace the line `if (/^ {0,3}(...)/.test(line)) fence = !fence;` and the following `if (!fence) {` with:

  ```ts
  const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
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
  if (fence === undefined) {
  ```

  The rest of the loop stays as it is. Verify: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "a fence closes only on a marker of the same kind and length"`, then `node --test plugins/lifecycle/test/ask.test.ts` (all tests, including "a heading inside an indented code fence stays in the group text" from R1.1), then `node /tmp/pi-pr60-review.XYn6hZ/nested-fence.mjs` and `node /tmp/pi-pr60-review.XYn6hZ/fence.mjs` (both exit 0 if the folder still exists). I spiked this exact code on a copy of the plugin: both examples, a tilde block holding a backtick line, the reviewer's first fence script and all 16 ask.test.ts tests passed.

- [x] R2.2 Run `pnpm check` from the repository root. Commit and push.

Not in this round: the reviewer's NOTE on tab-outline.tsx (a standalone option and a group wrapper can share a React key). R2 does not touch that file, so it stays out of this last round and goes to the backlog.

## Review fix round 3

No spec scenario changes in this round. This round fixes one finding only.

- [x] R3.1 CRLF spec files. `specOutline()` in `plugins/lifecycle/src/ask.ts` splits each spec file on `"\n"`, so in a CRLF file every line keeps a trailing carriage return. The fence pattern from R2.1 ends in `(.*)$`, and `.` does not match a carriage return, so no fence is seen and a literal heading inside a fence is dropped. The carriage returns also end up in the outline texts.

  Test first. In `plugins/lifecycle/test/ask.test.ts`, add the test "a CRLF spec keeps headings inside fences and has no carriage returns in the outline". Write `specs/example/spec.md` with `change()` as the lines below joined by `"\r\n"`, where "(blank)" is an empty line and the two fence lines start with three spaces. Keep the joined text in a `const crlfSpec`.

  ````text
  # Spec Delta
  (blank)
  ## Purpose
  (blank)
  Shows a Markdown example:
  (blank)
     ```markdown
  ## Purpose
     ```
  (blank)
  ## MODIFIED Requirements
  (blank)
  ### Requirement: Real requirement
  (blank)
  The system SHALL work.
  (blank)
  #### Scenario: Real scenario
  (blank)
  - **WHEN** asked
  - **THEN** it works
  (blank)
  ````

  Assert, with `const outline = specOutline(dir)`:
  - `outline.groups[0].markdown` equals these five lines joined by `"\n"`: "Shows a Markdown example:", an empty line, the opening fence line with its three spaces, "## Purpose", and the closing fence line with its three spaces.
  - `outline.groups[0].items` deep-equals `[{ title: "Real requirement", badge: "Modified", markdown: "The system SHALL work.", details: [{ title: "Real scenario", markdown: "- **WHEN** asked\n- **THEN** it works" }] }]`.
  - `JSON.stringify(outline)` does not contain `"\\r"` (no carriage return anywhere in the outline).
  - The Specs tab of `designTabs(dir)` keeps the file as it is: its `markdown` equals `"# example\n\n" + crlfSpec.trimEnd()`.

  It fails today on the first assertion: the group text keeps carriage returns and loses the inner "## Purpose" line.

  Fix: in `specOutline()`, change `readFileSync(path, "utf8").split("\n")` to `readFileSync(path, "utf8").split(/\r?\n/)`. Change nothing else. After the split no line has a trailing carriage return, and the texts are joined with `"\n"`, so none leaks into texts or titles. The op, Purpose, requirement and scenario patterns already end in `\s*$`, so they read the same lines as before. `designTabs()` builds the Specs tab markdown from its own `readFileSync`, which this change does not touch.

  Verify: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "a CRLF spec keeps headings inside fences and has no carriage returns in the outline"`, then `node --test plugins/lifecycle/test/ask.test.ts`, then from the repository root `node /tmp/pi-pr60-review.XYn6hZ/crlf-fence.mjs`, `nested-fence.mjs` and `fence.mjs` in the same folder (each exits 0 if the folder still exists; they need a git checkout because they run `git show`). I spiked this exact change in a local clone at 285022d4: this test, the three reviewer scripts and all 17 ask.test.ts tests passed.

- [x] R3.2 Run `pnpm check` from the repository root. Commit and push.
