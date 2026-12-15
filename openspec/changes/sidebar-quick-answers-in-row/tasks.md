# Tasks

Write each scenario's test first, see it fail on the current code, then make it pass. All e2e tests are in `apps/desktop/tests/core/sidebar-quick-answers.spec.ts` and use its `launchLead` helper. Run each with its scenario's `Verified by` command.

## 1. Test helpers

- [ ] 1.1 In `sidebar-quick-answers.spec.ts`, replace `groupUnderRow` (the row's following sibling) with `groupInRow = row.getByRole("group")` scoped to the lead's `.session-row` element, and use it in every test.
- [ ] 1.2 Add a helper `recordRowStates(window, sessionId)` that installs a `MutationObserver` on `document.body` (subtree, child list, attributes, character data) and, on every callback, pushes one string for the lead's row when it differs from the last one: `absent`, or `badge|groupName|ariaBusy|statusText` (stage badge text, the in-row group's `aria-label`, its `aria-busy`, and the visible progress text). Add `readRowStates(window)` that returns the list. Start it only after the held state is fully shown (the progress text is visible). A scenario's "records only the held state and then the final state" means: the list read after the final state is exactly `[held, final]`.
- [ ] 1.3 Add helpers `holdTaskArchive(harness)`, `releaseTaskArchive(harness, failWith?)` and `failNextRuntimeAnswer(harness, message)` that call the main test hooks of the same names (design decision 5).

## 2. Progress text and the main call

- [ ] 2.1 Add `quickAnswerProgress` to the `select` HostUiRequest in `packages/session-driver/src/types.ts`, and forward it in `packages/pi-sdk-driver/src/session-supervisor.ts` only when `quickAnswer` is true and every value is a string (design decision 2).
- [ ] 2.2 In `plugins/lifecycle/extensions/lifecycle.ts`, pass `quickAnswerProgress: { Merge: "Merging..." }` on the merge card and `quickAnswerProgress: { [ARCHIVE_OPTION]: "Archiving..." }` on the archive card.
- [ ] 2.3 Add the IPC channel `answerQuickQuestion` (`contracts/ipc.ts`, `electron/preload.ts`, `electron/ipc/register-desktop-ipc.ts` with `immediate` and `expectHostUiResponse`) and `AppStore.answerQuickQuestion` with its outcome waiters (design decisions 3 and 4), including `settleQuickAnswer(sessionRef, error?)` and its call in `archiveThreads`.
- [ ] 2.4 In `apps/desktop/electron/main.ts`, change the bridge `archiveTask` and add the hooks `holdTaskArchive`, `releaseTaskArchive` and `failNextRuntimeAnswer`, with `AppStore.failNextRuntimeAnswerForTest` (design decision 5).

## 3. The row

- [ ] 3.1 Write the test "the quick answer is part of the thread row" as in its scenario. Read the background with `getComputedStyle(row).backgroundColor`, and `:hover` / `:focus-within` with `row.evaluate((el, s) => el.matches(s), selector)`. Move the layout checks out of the old test "merge from the sidebar sends merge-approved and closes the card" into this test.
- [ ] 3.2 In `apps/desktop/src/features/threads/sidebar.tsx` and `apps/desktop/src/styles/sidebar.css`, move the group into the row as a grid item (design decision 1).
- [ ] 3.3 Update the tests "the quick answer is hidden for the open thread and in a collapsed folder" and "with the switch off a pending merge card stays out of the sidebar" to the reworded scenarios ("in the lead's row") and run them.

## 4. Progress until the outcome lands

- [ ] 4.1 Write the test "keep open from the sidebar shows its answer until the card closes". Hold the reply with `slowMainIpc(harness, { channels: [desktopIpc.answerQuickQuestion], holdReply: true })` and release it with `releaseMainIpc`. Read `archiveOffer` from `<worktree>/.pi-gui/bundled-plugins/lifecycle/state.json` (`launchLead` must return the worktree path).
- [ ] 4.2 Add `quickAnswerKey` in `apps/desktop/src/app/actions/action-keys.ts`, the `answering` entries, the pending view and the in-row error alert in `sidebar.tsx` (design decision 6). Switch the sidebar from `respondToHostUiRequest` to `api.answerQuickQuestion`.
- [ ] 4.3 Rewrite the test "merge from the sidebar sends merge-approved and closes the card" as in its new scenario. Before the click, read the task state file, and write it back with `stage: "done"`. Hold the reply with the existing release file and release it with `releaseReply()`. Wait until the row's stage badge says "Merged" while "Merging..." still shows, then start `recordRowStates`, then release.
- [ ] 4.4 Rewrite the test "archive task from the sidebar archives the lead" as in its new scenario, with `holdTaskArchive` / `releaseTaskArchive`.
- [ ] 4.5 Update the test "a press on a quick answer does not answer the card that replaces it" to hold and read `desktopIpc.answerQuickQuestion`, and run it with the replacement requirement's `Verified by` command.

## 5. A failed archive

- [ ] 5.1 Write the test "a failed archive from the sidebar shows the failure and the question again". The alert is `groupInRow.locator("xpath=following-sibling::*[1][@role='alert']")`.
- [ ] 5.2 In `apps/desktop/electron/orchestration/orchestration-runtime.ts`, emit `archiveTaskFailedEvent` when `archiveTask` fails. In the lifecycle plugin, move the archive offer into `offerArchive(ctx)` and offer it again on this thread's `pi-gui:archive-task-failed` (design decision 5).

- [ ] 5.3 Write the test "a runtime failure of a sidebar answer keeps the card and asks again" as in its scenario, with `failNextRuntimeAnswer`. Before decision 3 is in place (the sidebar still calls `respondToHostUiRequest`), it fails: the card vanishes and no alert shows.

## 6. Other tests and checks

- [ ] 6.1 In `apps/desktop/tests/core/remaining-responsive-actions.spec.ts`, test "a held quick answer runs once and a failure shows under its group": hold, count and release `desktopIpc.answerQuickQuestion` instead of `respondToHostUiRequest`. Run its `Verified by` command from `openspec/specs/action-feedback/spec.md`.
- [ ] 6.2 In `apps/desktop/tests/unit/remaining-action-calls.spec.ts`, add `answerQuickQuestion` to the call list and to `features/threads/sidebar.tsx`, and remove `respondToHostUiRequest` from `sidebar.tsx`. Run the file.
- [ ] 6.3 Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/thread-groups.spec.ts apps/desktop/tests/unit/question-dialogs.spec.ts apps/desktop/tests/unit/archive-task-request.spec.ts`, the lifecycle plugin's tests (`cd plugins/lifecycle && node --test "test/**/*.test.ts"`), every test in `sidebar-quick-answers.spec.ts`, `openspec validate sidebar-quick-answers-in-row --strict` and `pnpm check`, and verify all pass.

## Review fix round 1

E2E commands below use the core/background env of the scenarios' `Verified by` lines: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/sidebar-quick-answers.spec.ts -g "<test name>"`. No scenario text and no `Verified by` command changes in this round.

- [ ] RF1.1 (rule 1: demonstrated defect. `dialog.quickAnswerProgress?.[option]` reads inherited properties, so an option named `constructor` gets the progress text `function Object() { [native code] }` in the renderer, and main waits for a run or archive that never comes; reproduced in `/tmp/pi-review-147.qP712w/repro-progress-key.log` and `repro-progress-wait-and-test-race.log`.) One helper decides the progress text for main and the renderer:
  - In `apps/desktop/contracts/question-dialogs.ts`, add and export, right after `quickAnswerDialog`:
    ```ts
    /** The sender's progress text for an option; only the map's own entries count. */
    export function quickAnswerProgressText(
      dialog: QuickAnswerDialog,
      option: string,
    ): string | undefined {
      const progress = dialog.quickAnswerProgress;
      return progress && Object.hasOwn(progress, option) ? progress[option] : undefined;
    }
    ```
  - In `apps/desktop/electron/application/app-store.ts`, `answerQuickQuestion`: replace `dialog.quickAnswerProgress?.[option] !== undefined` with `quickAnswerProgressText(dialog, option) !== undefined`. Add `quickAnswerProgressText` to the existing import from `../../contracts/question-dialogs`.
  - In `apps/desktop/src/features/threads/sidebar.tsx`: in `sendQuickAnswer` replace `dialog.quickAnswerProgress?.[option] ?? "Answering..."` with `quickAnswerProgressText(dialog, option) ?? "Answering..."`; in `QuickAnswer` replace `answering.dialog.quickAnswerProgress?.[answering.option] ?? "Answering..."` with `quickAnswerProgressText(answering.dialog, answering.option) ?? "Answering..."`. Import it from `../../../contracts/question-dialogs` next to `splitQuestionTitle`. After this, no code outside the helper indexes `quickAnswerProgress` (check with `rg "quickAnswerProgress\?\.\[|quickAnswerProgress\[" apps/desktop`: no match outside `question-dialogs.ts`).
  - Regression test: in `apps/desktop/tests/unit/question-dialogs.spec.ts`, add the test "quick answer progress text comes only from the sender's own entries". Build a select dialog `{ kind: "select", requestId: "r", title: "Task done. Archive this thread?", options: ["Archive task", "constructor"], quickAnswer: true, quickAnswerProgress: { "Archive task": "Archiving..." } }`. Expect `quickAnswerProgressText` to return "Archiving..." for "Archive task", and `undefined` for "constructor", "toString", "__proto__" and "Keep open". Expect `undefined` for "Archive task" on the same dialog without `quickAnswerProgress`. It fails before the fix because the helper does not exist; to see the bug itself, temporarily change the helper body to `return dialog.quickAnswerProgress?.[option];` and see the "constructor" expectation fail, then restore it. Run `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/question-dialogs.spec.ts`.
  - Re-run the reviewer's repro in a scratch copy (not in the worktree): rename `KEEP_OPTION` to "constructor" in `plugins/lifecycle/extensions/lifecycle.ts` and "Keep open" to "constructor" in the test "keep open from the sidebar shows its answer until the card closes". Its e2e command must now exit 0 (the group is named "... Answering..." and clears after the release).

- [ ] RF1.2 (rule 3: the Review bar covers "the visible progress text", and hiding the label with `.session-row__quick-answer .action-indicator__label { display: none !important; }` left the Keep open test green; `/tmp/pi-review-147.qP712w/mutation-progress.log`. `toContainText` and the recorder's `textContent` ignore visibility.) In `apps/desktop/tests/core/sidebar-quick-answers.spec.ts`:
  - Add next to `groupInRow` in each test that needs it (or as a helper `progressLabel(group: Locator) => group.locator(".action-indicator__label")`): the label locator `groupInRow.locator(".action-indicator__label")`.
  - In the tests "merge from the sidebar sends merge-approved and closes the card", "archive task from the sidebar archives the lead", "keep open from the sidebar shows its answer until the card closes" and "a failed archive from the sidebar shows the failure and the question again", replace every `await expect(groupInRow).toContainText("<text>")` for "Merging...", "Archiving..." or "Answering..." with these two lines: `await expect(progressLabel(groupInRow)).toBeVisible();` and `await expect(progressLabel(groupInRow)).toHaveText("<text>");`.
  - In `recordRowStates`, record the label text only when it is visible: replace `group?.querySelector(".action-indicator__label")?.textContent ?? ""` with `(() => { const label = group?.querySelector(".action-indicator__label"); return label?.checkVisibility() ? (label.textContent ?? "") : ""; })()`. The expected recorder lists stay as they are.
  - Prove it: in a scratch edit, add the reviewer's rule `.session-row__quick-answer .action-indicator__label { display: none !important; }` at the end of `apps/desktop/src/styles/sidebar.css` and run the e2e commands of the merge, archive and keep open tests: each must exit 1 at a `toBeVisible` of the label. Revert the scratch edit and see all three pass.

- [ ] RF1.3 (rule 1 and rule 5, `apps/desktop/tests/AGENTS.md`: "Wait on the app's real state, not on what happens to be visible". The archive test reads the pending dialogs once after renderer-only progress shows; with `slowMainIpc(harness, { channels: [desktopIpc.answerQuickQuestion], delayMs: 2000 })` before the click it failed with 1 dialog while the product was right; `/tmp/pi-review-147.qP712w/repro-archive-test-race.log`.) In `apps/desktop/tests/core/sidebar-quick-answers.spec.ts`:
  - Test "archive task from the sidebar archives the lead": replace `expect(await pendingDialogCount(window)).toBe(0);` with `await expect.poll(() => pendingDialogCount(window)).toBe(0);`, and move it to directly after the click on "Archive task", before the UI assertions. `recordRowStates` still starts after it and after the label checks.
  - Test "merge from the sidebar sends merge-approved and closes the card" has the same one-shot read after the model-input poll (main removes the card after the runtime replies, which can land after the plugin starts the turn). Replace `expect(await pendingDialogCount(window)).toBe(0);` there with `await expect.poll(() => pendingDialogCount(window)).toBe(0);` at the same place.
  - Prove it: in a scratch edit, add `await slowMainIpc(harness, { channels: [desktopIpc.answerQuickQuestion], delayMs: 2000 });` directly before the click on "Archive task" in the archive test and run its e2e command: it must exit 0. Remove the scratch edit.

- [ ] RF1.4 Commit the test, helper and product changes of RF1.1 to RF1.3 together with this `tasks.md` edit, push, then run every test in `sidebar-quick-answers.spec.ts`, `apps/desktop/tests/unit/question-dialogs.spec.ts`, `openspec validate sidebar-quick-answers-in-row --strict` and `pnpm check`, and verify all pass.

No finding was refuted.

## Review fix round 2

No scenario text and no `Verified by` command changes in this round. E2E commands use the core/background env of the scenarios' `Verified by` lines.

- [ ] RF2.1 (rule 3: the Review bar covers "the visible progress text". Playwright's `toBeVisible()` and bare `checkVisibility()` ignore opacity, so `.session-row__quick-answer .action-indicator__label { opacity: 0 !important; }` left the Keep open test green; `/tmp/pi-review-147.qP712w/rf1-opacity-zero.log`.) Replace both visibility checks in `apps/desktop/tests/core/sidebar-quick-answers.spec.ts` with one page-side check that covers the whole class of "hidden but counted visible".
  - Add this module-level function next to `progressLabel`. It runs in the page, so it uses no imports and no outer variables:
    ```ts
    // Runs in the page: "shown", or the first reason the label's text cannot be seen.
    function progressTextShown(label: Element): string {
      if (!label.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return "hidden";
      const alpha = (color: string) => {
        const match = /rgba?\(([^)]+)\)/.exec(color);
        const parts = match ? match[1]!.split(/[\s,/]+/).filter(Boolean) : [];
        return parts.length > 3 ? Number.parseFloat(parts[3]!) : 1;
      };
      const style = getComputedStyle(label);
      if (alpha(style.color) === 0 || alpha(style.webkitTextFillColor) === 0) {
        return "transparent text";
      }
      const range = document.createRange();
      range.selectNodeContents(label);
      const text = range.getBoundingClientRect();
      if (text.width < 1 || text.height < 1) return "no text box";
      for (let el: Element | null = label; el; el = el.parentElement) {
        const s = getComputedStyle(el);
        if (s.overflowX === "visible" && s.overflowY === "visible") continue;
        const box = el.getBoundingClientRect();
        if (
          text.left < box.left - 1 ||
          text.right > box.right + 1 ||
          text.top < box.top - 1 ||
          text.bottom > box.bottom + 1
        ) {
          return "clipped";
        }
      }
      if (text.left < 0 || text.top < 0 || text.right > innerWidth || text.bottom > innerHeight) {
        return "off screen";
      }
      for (let el: Element | null = label; el; el = el.parentElement) {
        const s = getComputedStyle(el);
        if (s.filter !== "none" || s.clipPath !== "none" || s.maskImage !== "none") {
          return "visual effect";
        }
        if (el.classList.contains("session-row")) break;
      }
      return "shown";
    }
    ```
  - `expectProgress(group, text)` becomes: `await expect(progressLabel(group)).toHaveText(text);` then `await expect.poll(() => progressLabel(group).evaluate(progressTextShown)).toBe("shown");`. Remove its `toBeVisible()` line.
  - `recordRowStates`: as its first statement, run `await window.evaluate(\`window.__progressTextShown = ${progressTextShown.toString()};\`)` (a string expression, so the page's content security policy does not apply). In the recorder's `read`, replace `label?.checkVisibility() ? (label.textContent ?? "") : ""` with `label && (window as unknown as { __progressTextShown(el: Element): string }).__progressTextShown(label) === "shown" ? (label.textContent ?? "") : ""`. The expected recorder lists stay as they are.
  - What the check covers, and the reviewer-style mutation that proves each part. For each row, in a scratch edit append the rule to the end of `apps/desktop/src/styles/sidebar.css` (selector `.session-row__quick-answer .action-indicator__label` unless another is given, every declaration with `!important`), run the e2e command of "keep open from the sidebar shows its answer until the card closes", see it exit 1 at the `expect.poll` of `expectProgress`, and revert:
    1. `display: none` (reason "hidden")
    2. `visibility: hidden` ("hidden")
    3. `opacity: 0` ("hidden"; the reviewer's mutation. Also run the merge and archive tests' commands with it: both exit 1)
    4. selector `.session-row__quick-answer .action-indicator--labelled`, `opacity: 0` (an ancestor; "hidden")
    5. `width: 0; min-width: 0` (zero width; "clipped")
    6. `display: block; height: 0` (zero height; "clipped")
    7. `font-size: 0` ("no text box")
    8. `color: transparent` ("transparent text")
    9. `-webkit-text-fill-color: transparent` ("transparent text")
    10. `max-width: 6px; min-width: 0` (truncated to an ellipsis; "clipped")
    11. `text-indent: -9999px` ("clipped")
    12. `transform: translateX(-3000px)` ("clipped" by the sidebar)
    13. `position: absolute; left: -9999px` ("clipped" by the sidebar)
    14. `clip-path: inset(50%)` ("visual effect")
    15. `filter: opacity(0)` ("visual effect")
    16. `mask-image: linear-gradient(transparent, transparent)` ("visual effect")
    17. selector `.session-row:has(.session-row__quick-answer)`, `filter: opacity(0)` (the row; "visual effect")
    After reverting all scratch edits, run the e2e commands of the merge, archive, keep open and failed-archive tests: all exit 0.
  - What it leaves out, and why (recorded in the design's Review bar): text in the same color as the background behind it (the background is a mix of partly transparent layers, so a color comparison would test the theme, and the Review bar already leaves colors out); text covered by another element (a hit test would fail on tooltips or the pointer covering the row in a correct app); effects on elements above the row (they would hide the whole sidebar, which every sidebar test sees).
  - Spike evidence for the plan (throwaway clone `/tmp/spike-351` at `2d853181`, the CSS rules injected into the running page instead of rebuilt): with the label of each of the merge ("Merging..."), archive ("Archiving...") and keep open ("Answering...") rows shown normally, the function returns "shown", and the text box equals the label box (no truncation). Each of mutations 1 to 17 returns the reason listed. `color` set to the sidebar's background returns "shown" (left out above). Bare `checkVisibility()` returned true for mutations 2 to 17.

- [ ] RF2.2 Commit RF2.1 with this `tasks.md` edit and the `design.md` Review bar bullet, push, then run every test in `sidebar-quick-answers.spec.ts`, `openspec validate sidebar-quick-answers-in-row --strict` and `pnpm check`, and verify all pass.

No finding was refuted.

## Review fix round 3

No scenario text and no `Verified by` command changes in this round. E2E commands use the core/background env of the scenarios' `Verified by` lines.

- [ ] RF3.1 (rule 3: the Review bar, as updated in round 2, covers transparent progress text. The alpha parser in `progressTextShown` reads only `rgb()`/`rgba()` and defaults to 1, so `color: color-mix(in srgb, var(--text-strong) 0%, transparent)`, which Chromium reports as `color(srgb 0 0 0 / 0)`, counted as shown and the Keep open test passed; `/tmp/pi-review-147.qP712w/rf2-color-mix-transparent.log` and `rf2-color-mix-computed.log`.) In `apps/desktop/tests/core/sidebar-quick-answers.spec.ts`, function `progressTextShown`: stop parsing colour strings. Let the browser resolve the colour by painting it on a 1x1 canvas and reading the pixel's alpha, and multiply by the opacity of the label and all its ancestors.
  - Replace everything from `const alpha = (color: string) => {` through the closing `}` of the `if (alpha(style.color) === 0 || alpha(style.webkitTextFillColor) === 0) { return "transparent text"; }` block with exactly:
    ```ts
      const canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      const context = canvas.getContext("2d", { willReadFrequently: true })!;
      // A colour the canvas cannot read keeps the transparent value, so it fails instead of passing.
      const alphaOf = (color: string) => {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = "rgba(0, 0, 0, 0)";
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        return context.getImageData(0, 0, 1, 1).data[3]! / 255;
      };
      const style = getComputedStyle(label);
      let opacity = 1;
      for (let el: Element | null = label; el; el = el.parentElement) {
        opacity *= Number(getComputedStyle(el).opacity);
      }
      if (Math.min(alphaOf(style.color), alphaOf(style.webkitTextFillColor)) * opacity < 0.1) {
        return "transparent text";
      }
    ```
    Leave the rest of the function, `expectProgress` and `recordRowStates` as they are (the recorder installs the same function, so it gets the fix too).
  - Why this closes the class: the canvas accepts every colour form Chromium reports as a computed value, so no string format is parsed in the test. The threshold 0.1 also catches text that is nearly transparent (a low colour alpha or a low opacity on the label or an ancestor), which `checkVisibility({ opacityProperty: true })` misses because it only checks opacity 0.
  - Prove it. For each mutation, in a scratch edit append `.session-row__quick-answer .action-indicator__label { <declaration> !important; }` to the end of `apps/desktop/src/styles/sidebar.css`, run the e2e command of "keep open from the sidebar shows its answer until the card closes", and revert. Each of these must exit 1 with `Received: "transparent text"`:
    1. `color: color-mix(in srgb, var(--text-strong) 0%, transparent)` (the reviewer's mutation)
    2. `-webkit-text-fill-color: color-mix(in srgb, var(--text-strong) 0%, transparent)`
    3. `color: oklch(70% 0.1 200 / 0)`
    4. `-webkit-text-fill-color: oklch(70% 0.1 200 / 0)`
    5. `color: lab(50% 20 30 / 0)`
    6. `color: hwb(120 10% 10% / 0)`
    7. `color: color(display-p3 1 0 0 / 0)`
    8. `color: rgba(255, 0, 0, 0.02)` (nearly transparent)
    9. `opacity: 0.02` (nearly transparent through opacity)
    These two must exit 0, because a correct label in another colour form is still shown:
    10. `color: oklch(70% 0.1 200)`
    11. `color: color-mix(in srgb, var(--text-strong) 60%, transparent)` (alpha 0.6)
    After reverting every scratch edit, run the e2e commands of the merge, archive, keep open and failed-archive tests: all exit 0. Also re-run round 2's mutation 8 (`color: transparent`) and mutation 3 (`opacity: 0`) once each: both still exit 1.
  - Spike evidence (throwaway clone `/tmp/spike-351` at `dbc042f2`, real Electron, the label held at "Answering..."): Chromium reported the computed colours as `color(srgb 0 0 0 / 0)`, `oklch(0.7 0.1 200 / 0)`, `lab(50 20 30 / 0)`, `lch(50 30 40 / 0)`, `oklab(0.6 0.1 0.1 / 0)`, `rgba(26, 230, 26, 0)` (for hwb), `color(display-p3 1 0 0 / 0)` and `rgba(0, 0, 0, 0)`. The canvas read alpha 0 for each, 0.02 for `rgba(255, 0, 0, 0.02)`, 0.6 for the 60% mix, 1 for opaque oklch and display-p3, and 0 for an unreadable string. With the replaced block, the function returned "transparent text" for every transparent and nearly transparent case (on `color` and on `-webkit-text-fill-color`), and "shown" for the real label and the opaque and 60% cases. The merge, archive, keep open and failed-archive tests passed with it (5 passed with the spike test). With mutation 1 built into `sidebar.css`, the Keep open command exited 1 with `Expected: "shown"`, `Received: "transparent text"`.

- [ ] RF3.2 Commit RF3.1 with this `tasks.md` edit, push, then run every test in `sidebar-quick-answers.spec.ts`, `openspec validate sidebar-quick-answers-in-row --strict` and `pnpm check`, and verify all pass.

No finding was refuted.
