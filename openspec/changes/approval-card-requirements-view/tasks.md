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

- [ ] 1.1 Add `HostUiOutline`, `HostUiOutlineGroup`, `HostUiOutlineItem`, `HostUiOutlineDetail` and the optional `outline` on `HostUiTab` in `packages/session-driver/src/types.ts`, as in design.md decision 1. Export the new types from `packages/session-driver/src/index.ts`. Verify with `pnpm --filter @pi-gui/session-driver run build`.
- [ ] 1.2 Write the test "an outline on a tab reaches the question and a malformed outline is dropped alone" in `packages/pi-sdk-driver/test/confirm-tabs.test.mts`, using the file's `setup()` and `ask()`. Cases: two tabs where the first has a well-formed outline (two groups, one item with a badge, one detail) -> `request.tabs` deep-equals the input; then the outline with an empty group title, with an item that has no `details` key, and an outline that is the string `"x"` -> both tabs keep label and markdown and `"outline" in tab` is false for both. Run it and see it fail.
- [ ] 1.3 In `packages/pi-sdk-driver/src/confirm-tabs.ts`, add `outlineOf(value: unknown): HostUiOutline | undefined` with the shape rules of design.md decision 2. It returns a fresh copy with only the known fields. In `confirmTabs()`, add `outline` to a tab only when `outlineOf` returns one. Never add an `outline: undefined` key. Verify that the 1.2 test and the two existing tests in that file pass with `pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/confirm-tabs.test.mts "<name>"`.

## 2. The plugin sends the outline

- [ ] 2.1 Write the test "the Specs tab outlines each capability's requirements and scenarios without the spec headings" in `plugins/lifecycle/test/ask.test.ts`, with the file's `change()` helper. Fixture: `specs/farewell/spec.md` with `# Spec Delta`, `## Purpose` and one line of purpose text, `## ADDED Requirements` with one requirement and two scenarios (WHEN, THEN, Verified by lines), and `## MODIFIED Requirements` with one requirement and one scenario; `specs/greeting/spec.md` with `## REMOVED Requirements` and one requirement with `**Reason**` and `**Migration**` lines, followed by `## RENAMED Requirements` with the lines ``- FROM: `### Requirement: Old greeting` `` and ``- TO: `### Requirement: New greeting` ``. The "greeting" group's text must equal that RENAMED heading and its two lines. Assert every point of the design-gate scenario, including that the Specs tab's markdown is unchanged. Run it and see it fail.
- [ ] 2.2 Add `specOutline(changeDir)` to `plugins/lifecycle/src/ask.ts` with the rules in design.md decision 3, and set `outline: specOutline(changeDir)` on the Specs tab in `designTabs()`. The plugin has no dependency on `@pi-gui/session-driver` and must not get one, so declare `DesignOutline` in `ask.ts` with the same shape as `HostUiOutline`, and widen the local `DesignTab` interface with `outline?: DesignOutline`. Verify with `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/ask.test.ts "the Specs tab outlines each capability's requirements and scenarios without the spec headings"`, and that the whole of `plugins/lifecycle/test/ask.test.ts`, `lifecycle-approval.test.ts` and `lifecycle-switch-task-kind.test.ts` still pass.

## 3. Folded layout

- [ ] 3.1 Create `apps/desktop/tests/core/approval-spec-layout.spec.ts`. Copy the `ask()` and `selectedSessionRef()` helpers from `tests/core/question-cards.spec.ts`. Add one fixture outline used by every test: group "greeting" with text "Greets people." and items "Hello" (text "The system SHALL say hello.", details "Known user" and "Unknown user", each with WHEN and THEN text) and "Goodbye" (badge "Modified", text "The system SHALL say goodbye.", one detail "Leaving"); group "farewell" with text "" and item "Wave" (badge "Removed", text "Reason: no longer needed.", no details). The confirmation has tabs "Proposal" (markdown) and "Specs (3 scenarios)" (markdown plus this outline). Add a helper `setSpecLayout(window, layout)` that writes `localStorage["pi-gui:approval-spec-layout"]`.
- [ ] 3.2 Write the test "an outlined tab folds its scenarios and opens them in place" for the scenario "Scenario: Scenarios are folded and open in place". Run it and see it fail.
- [ ] 3.3 Create `apps/desktop/src/features/extensions/tab-outline.tsx` with `FoldedOutline` as in design.md decision 6, and `OutlinedTab`, which for now always renders `FoldedOutline`. In `QuestionTabs` (`question-card.tsx`), render `OutlinedTab` for a tab with `outline`, and `MessageMarkdown` otherwise. Add the `.tab-outline*` styles to `apps/desktop/src/styles/main.css`, including `h5` sizing inside `.question-card__body` (1em, same weight as `h4`). Verify that the 3.2 test passes, and that `tests/core/question-cards.spec.ts` and `tests/core/long-dialogs.spec.ts` still pass.

## 4. Two-pane layout

- [ ] 4.1 Create `apps/desktop/src/features/extensions/spec-layout-preference.ts` as in design.md decision 4.
- [ ] 4.2 Write the tests "two panes list the requirements and show the selected one beside the list" and "a narrow card shows folded scenarios even with two panes chosen" in `approval-spec-layout.spec.ts`, for the two scenarios of "An outlined tab can show two panes". Call `setSpecLayout(window, "outline")` before the confirmation is asked. For the narrow test, call `harness.electronApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setSize(640, 800))` before asking. Run them and see them fail.
- [ ] 4.3 Add `OutlinePanes` to `tab-outline.tsx` as in design.md decision 7. Make `OutlinedTab` read `useSpecLayout()`, measure the body width with a `ResizeObserver` (design.md decision 8), and render `OutlinePanes` only for `"outline"` at a width of 640 or more. Give the body the class `question-card__body--panes` while `OutlinePanes` shows, with the fixed height from decision 7. Verify that both 4.2 tests and the 3.2 test pass.

## 5. Experimental setting

- [ ] 5.1 Write the test "the spec layout setting defaults to folded, switches to two panes and survives a restart" in `approval-spec-layout.spec.ts`. Launch with one `makeUserDataDir()` profile, close, and launch again with the same profile, as `tests/core/settings-language.spec.ts` does. Open Settings the same way that file does, click the nav button "Experimental features", and check `aria-pressed` on the "Folded scenarios" and "Two panes" buttons. Go back to the thread, then ask the confirmation and open its Specs tab to check the layout. Run it and see it fail.
- [ ] 5.2 Add the section, the page component, the English copy in `apps/desktop/src/i18n/messages/en.ts`, the `SettingsView` branch for `section === "experimental"`, and the palette entry, all as in design.md decision 5. Verify that the 5.1 test passes, and that `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/renderer-copy.spec.ts apps/desktop/tests/unit/i18n.spec.ts` passes.

## 6. Integration

- [ ] 6.1 Run `pnpm check` from the repository root and fix what it reports.
- [ ] 6.2 Run the whole of `apps/desktop/tests/core/approval-spec-layout.spec.ts`, `question-cards.spec.ts` and `long-dialogs.spec.ts` once more.
- [ ] 6.3 Look at the real Electron surface: with a temporary local Playwright script (not committed), take screenshots of an outlined Specs tab built from `designTabs()` on `openspec/changes/archive/2026-12-09-pi-runtime-process`, in both layouts, in light and dark themes, at 1480x980. Check them by eye against `/tmp/approval-card-poc/screenshots/A-1-collapsed-dense.png` and `B-2-other-selected-dense.png`, and report what you saw.
