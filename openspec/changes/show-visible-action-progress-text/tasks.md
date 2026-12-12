## 1. Tests first

- [ ] 1.1 Create `apps/desktop/tests/core/visible-action-progress.spec.ts`. Copy the small helpers it needs from `apps/desktop/tests/core/responsive-actions.spec.ts` (`launchWith`, `threadRow`, `folderRow`, `hold`, `release`, `openFolderMenu`). Write the four tests named in the scenarios of `specs/action-feedback/spec.md`, with exactly those names. Locate the visible text as `<scope>.locator(".action-indicator__label")` and assert `toBeVisible()`, `toHaveText(...)` and `toHaveAttribute("aria-hidden", "true")`. Assert the name with `getByRole("status", { name: "<text>" })`. Compare edges with `boundingBox()`: label `x + width` <= other element `x`. For the thread row, measure against `.session-row__action-cluster`; move the pointer off the row with `window.getByTestId("composer").hover()` before the first checks. For the header test, follow "the header shows progress and errors for the open thread" without the failure. For the grouping test, follow "grouping and open folder show progress on their controls and run once" up to the grouping click, and scope to `.section__head .section__tools`; assert `.action-indicator__label` has count 0. Release every held handler before closing.
- [ ] 1.2 Run the file and confirm the three placement tests fail on the current code and the grouping test passes: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/visible-action-progress.spec.ts`.

## 2. Visible progress text

- [ ] 2.1 In `apps/desktop/src/app/actions/action-feedback.tsx`, add `readonly showLabel?: boolean` to `ActionPendingIndicator`. With it, add the class `action-indicator--labelled` to the status span and render `<span className="action-indicator__label" aria-hidden="true">{status.label}</span>` after the spinner. Keep `role`, `aria-label` and `title` unchanged.
- [ ] 2.2 In `apps/desktop/src/styles/actions.css`, add the rules listed under "Styles" in `design.md`.
- [ ] 2.3 Pass `showLabel` in `apps/desktop/src/features/threads/sidebar.tsx` at the thread row indicator (`session-row__trailing`) and the folder row indicator (`workspace-row__actions`). Change no other call site.
- [ ] 2.4 In `apps/desktop/src/features/threads/chat-header-actions.tsx`, pass `showLabel` and move the `ActionPendingIndicator` before the "Thread actions" button inside `.chat-header__menu-wrap`.
- [x] 2.5 Run the new spec file again; all four tests pass. Then run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-actions.spec.ts apps/desktop/tests/core/composer-responsive-actions.spec.ts` to confirm the existing action feedback tests still pass. Run the repository typecheck and lint from `docs/ci-baseline.md`.
- [x] 2.6 Take a screenshot of each of the three places while the action is held (call `window.screenshot` in each new test when `PI_APP_RESPONSIVE_PROOF_DIR` is set, like `captureProof` in `responsive-actions.spec.ts`), check that the text is readable and does not overlap anything, and attach the screenshots to the pull request.

## Review fix round 1

The layout numbers below were measured in Electron on head 38347b28, with the CSS injected at runtime (spike in `/tmp/spike-204-11-r1`, file `final.css`). Results at the narrowest sidebar (200 px): the folder row shows 61 of the 64 px of "Renaming..." while not hovered, and the folder name is 19 px. A pinned, hovered thread row with archive and pin pending shows one spinner, 35 px of "Archiving...", a right edge exactly at the action buttons, and an 8 px title. Taking a screenshot of the label box with and without `visibility: hidden` tells painted text from text with `opacity: 0`.

Do R1.1 first and confirm that the tests named there fail on 38347b28. Then do R1.2 and R1.3, then R1.4. `design.md` is already updated.

- [x] R1.1 (findings 3 and 4, and the new scenario) Tests in `apps/desktop/tests/core/visible-action-progress.spec.ts`.
  - Add `async function setNarrowestSidebar(window: Page)`. It focuses `window.getByRole("separator", { name: "Sidebar width" })`, presses `Home`, and then waits with `expect.poll` until `window.locator("aside.sidebar").boundingBox()` has width 200.
  - Add `async function expectReadableText(window: Page, label: Locator)`. Steps: `await expect(label).toBeVisible()`. Read `box = await label.boundingBox()` and `full = await label.evaluate((el) => el.scrollWidth)`. Assert `box.width >= Math.min(28, full) - 0.5`. Take `shown = await window.screenshot({ clip: box, animations: "disabled" })`. Set `el.style.visibility = "hidden"` on the label with `label.evaluate`, take `hidden` the same way, and clear `el.style.visibility` again. Assert `shown.equals(hidden)` is `false`.
  - Call `expectReadableText` inside `expectVisibleLabel`, after its existing assertions. `expectVisibleLabel` must take `window` as its first argument for this.
  - Thread row test: no other change. It now also checks painting, both off the row and on hover.
  - Header test: no other change.
  - New test "two pending actions on a thread row at the narrowest sidebar show one progress text inside the row": launch with one workspace and create threads "Keep me" and "Archive me". Call `setNarrowestSidebar`. Hold `desktopIpc.archiveSession` and `desktopIpc.setSessionPinned` with one call, `slowMainIpc(harness, { channels: [both], hold: true })`. Hover the row and click `Archive Archive me`. Wait for 1 archive call. Hover the row again and click the button named `/^Pin Archive me/`. Wait for 1 pin call, then hover the row. Assert:
    - `row.getByRole("status", { name: "Pinning...", exact: true })` and `row.getByRole("status", { name: "Archiving...", exact: true })` each have count 1.
    - `row.locator(".action-indicator__spinner")` has count 1 and is visible.
    - `row.locator(".action-indicator__label")` has count 1 and text "Archiving...". Pass it to `expectReadableText`.
    - The label's `x` is at or right of the row's `x`. Call `expectLabelLeftOf(label, row.locator(".session-row__action-cluster"))`. `row.locator(".session-row__title").boundingBox()` has width > 0.
    - Release both handlers.
  - Folder row test, changed to match the reworded scenario: call `setNarrowestSidebar` right after `waitForWorkspaceByPath`. After the rename call is seen, run `window.getByTestId("composer").hover()`. Assert the label with `expectVisibleLabel`. Assert that `.workspace-row__name` has width > 0. Assert that `row.getByRole("button", { name: /^Run a script in / })` and `row.getByRole("button", { name: /^New thread in / })` are hidden (`toBeHidden()`). Call `expectLabelLeftOf(label, row.getByRole("button", { name: /^Workspace actions for / }))`. Then `row.hover()` and assert: the "New thread in" button is visible, `status.locator(".action-indicator__label")` is hidden, and `status.locator(".action-indicator__spinner")` is visible. The workspace is made with `makeWorkspace`, so the Run button shows; it is disabled when there are no scripts, and that is fine.
  - Grouping test: add `await expect(status.locator(".action-indicator__spinner")).toBeVisible();` after the `title` assertion.
  - On 38347b28, the new two-action test must fail (the label box starts left of the row), and the folder test must fail (box 1 px wide at 200 px). Record both failures in the PR description.
- [x] R1.2 (finding 2) One spinner and one text per place. In `ActionPendingIndicator` (`apps/desktop/src/app/actions/action-feedback.tsx`):
  - First compute `const shown = statuses.filter((status) => status.phase === "pending" && status.indicatorVisible);` and map over `shown`.
  - Without `showLabel`, render each status exactly as today.
  - With `showLabel`, render the last entry of `shown` as today's labelled indicator (spinner plus `.action-indicator__label`). Render every earlier entry as `<span key={status.key} className="action-indicator action-indicator--stacked" role="status" aria-label={status.label} title={status.label} />`, with no children.
- [x] R1.3 (findings 1 and 2) CSS in `apps/desktop/src/styles/actions.css`.
  - Change `.action-indicator--labelled` from `min-width: 0` to `min-width: 46px`. Keep `width: auto; height: auto; gap: 4px;`.
  - Add `min-width: 28px;` to `.action-indicator__label`, in place of `min-width: 0`.
  - Keep `.session-row__trailing .action-indicator__label { max-width: 112px; }`, the existing `.workspace-row:has(.action-indicator--labelled)` grid rule, `.workspace-row__actions { min-width: 0; }` and `.workspace-row__actions .action-indicator--labelled { flex: 0 1 auto; }`.
  - Append these rules at the end of the file, so they come after the existing `.session-row__trailing .action-indicator { flex: none; }` rule:
    ```css
    .action-indicator--stacked {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }

    .session-row:has(.action-indicator--labelled) {
      grid-template-columns: var(--thread-disclosure-width) minmax(40px, 1fr) minmax(0, auto);
    }

    .session-row__trailing .action-indicator--labelled {
      flex: 0 1 auto;
    }

    .session-row__trailing:has(.action-indicator--labelled) {
      padding-left: 0;
    }

    .session-row__trailing:has(.action-indicator--labelled) .session-row__workspace-icon {
      display: none;
    }

    .session-row:is(:hover, :focus-within) .session-row__trailing:has(.action-indicator--labelled),
    .session-row--pinned .session-row__trailing:has(.action-indicator--labelled) {
      min-width: var(--thread-action-cluster-width);
    }

    .workspace-row:has(.action-indicator--labelled):not(:hover):not(:has(:focus-visible))
      .workspace-row__actions
      > .workspace-row__action-button {
      display: none;
    }

    .workspace-row:has(.action-indicator--labelled):is(:hover, :has(:focus-visible))
      .action-indicator--labelled {
      min-width: 0;
    }

    .workspace-row:has(.action-indicator--labelled):is(:hover, :has(:focus-visible))
      .action-indicator__label {
      display: none;
    }
    ```
  - Why: the thread title column keeps at least 40 px (status dot plus some title). The label shrinks with an ellipsis, but never below 28 px. A worktree thread hides its worktree icon while the text shows, just as it hides the time. On a folder row, the Run and New thread buttons make room for the text while the row is neither hovered nor keyboard-focused. On hover or keyboard focus, the buttons come back and the row shows only the spinner, with the text still in the tooltip.
- [x] R1.4 Run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/visible-action-progress.spec.ts`. All five tests must pass. Then run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/responsive-actions.spec.ts apps/desktop/tests/core/composer-responsive-actions.spec.ts`, and the typecheck and lint from `docs/ci-baseline.md`. Commit the spec edit (`openspec/changes/show-visible-action-progress-text/specs/action-feedback/spec.md`), this `tasks.md` and `design.md` together with the fix, and push. Replace the PR screenshots with ones from `PI_APP_RESPONSIVE_PROOF_DIR` that include the two-action thread row and the 200 px folder row.

Refuted findings: none.

- [x] R1.5 (amendment check: the folder rename scenario must not weaken approved checks) In the test "a slowed project rename shows its progress text on the folder row" in `apps/desktop/tests/core/visible-action-progress.spec.ts`:
  - Next to the existing width check on `.workspace-row__name` (line ~146), add `await expect(row.locator(".workspace-row__name")).toBeVisible();`. Keep the width check.
  - After the hover assertions (after the visible-spinner check, line ~157), add `await expectLabelLeftOf(status, newThread);`. Here `status` is the status named "Renaming..." and `newThread` is the "New thread in" button the test already locates. The helper only compares boxes, so it works on the status.
  - Run the test with its Verified-by command and see it pass. Commit with the spec edit and push.

## Review fix round 2

Both findings were checked in Electron on head 21adb46b with the CSS injected at runtime. The spike files are `/tmp/pi-pr105-review.5dKARf/r1/folder-keyboard-fix2.spec.ts` (CSS in `/tmp/spike-204-11-r1/fix2.css`) and `/tmp/pi-pr105-review.5dKARf/r1/spinner-paint-spike.spec.ts`.
- Finding 1: the reviewer's keyboard test fails on 21adb46b. With the rule from R2.3 it passes, and focus lands on "New thread in Renamed slowly". All existing folder checks still pass with that rule: the buttons count as hidden, the text is readable, and the buttons come back on hover. Cause: `display: none` takes the buttons out of the focus order while focus moves, so Tab falls to `body`. A box with zero width and height stays focusable, and Playwright counts it as hidden.
- Finding 2: the screenshot paint check is true for the normal spinner and false with `opacity: 0` on it.

Do R2.1 first and confirm that the folder test and the grouping test fail on 21adb46b (the grouping test only when the spinner is transparent; see R2.1). Then do R2.2 and R2.3, then R2.4.

- [x] R2.1 (findings 1 and 2) Tests in `apps/desktop/tests/core/visible-action-progress.spec.ts`.
  - Split the paint part out of `expectReadableText`. Add `async function expectPainted(window: Page, target: Locator)`. It asserts `toBeVisible()`, reads `boundingBox()`, and takes the screenshot with `animations: "disabled"`. Then it sets `style.visibility = "hidden"`, takes a second screenshot, clears the style, and asserts the two buffers differ. `expectReadableText` keeps its 28 px width check and calls `expectPainted(window, label)` in place of its own screenshot code.
  - Replace each spinner `toBeVisible()` with `await expectPainted(window, <same spinner locator>)`. These are on line ~158 (folder hover), line ~191 (two-action row; keep the `toHaveCount(1)` before it) and line ~253 (grouping).
  - In the folder test, after the existing hover block and before the release, add:
    - `await window.getByTestId("topbar").hover();`
    - `const select = row.locator(".workspace-row__select"); await select.focus(); await select.press("Shift+Tab"); await window.keyboard.press("Tab");`. This brings focus back with the keyboard, so the button matches `:focus-visible`.
    - `await expect(select).toBeFocused(); await expect(newThread).toBeVisible(); await expect(status.locator(".action-indicator__label")).toBeHidden();`
    - `await window.keyboard.press("Tab"); await expect(newThread).toBeFocused();`. The Run button of a workspace with no scripts is disabled, so Tab skips it.
  - On 21adb46b, the folder test must fail at the last `toBeFocused`. To show that the grouping paint check works, add `.action-indicator__spinner { opacity: 0 !important; }` with `window.addStyleTag` in a scratch copy of the test; it must fail. Do not commit the scratch copy. Record both results in the PR description.
- [x] R2.2 (finding 2) No product change. The spinner already paints. R2.1 makes the checks require it.
- [x] R2.3 (finding 1) In `apps/desktop/src/styles/actions.css`, replace the body of the rule `.workspace-row:has(.action-indicator--labelled):not(:hover):not(:has(:focus-visible)) .workspace-row__actions > .workspace-row__action-button` (now `display: none;`) with:
    ```css
      position: absolute;
      width: 0;
      height: 0;
      min-width: 0;
      padding: 0;
      border: 0;
      overflow: hidden;
      opacity: 0;
      pointer-events: none;
    ```
  - Keep the selector and the two `:is(:hover, :has(:focus-visible))` rules after it unchanged. `.workspace-row` is already `position: relative`, so the zero-size buttons stay inside the row. `position: absolute` takes them out of the flex row, so the text gets their room as before.
- [x] R2.4 Run `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/visible-action-progress.spec.ts`. All five tests must pass. Then run the responsive-actions and composer-responsive-actions specs from R1.4, plus the typecheck and lint. Commit `specs/action-feedback/spec.md`, this `tasks.md`, the test and the CSS together, and push.

Refuted findings: none.

