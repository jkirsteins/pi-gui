# Tasks

## 1. Tests first

- [x] 1.1 In `apps/desktop/tests/core/sidebar-model-mark.spec.ts` delete the test "the mark is vertically centered on the title". Add "the mark is centered with the trailing icons": extend the fixture (an option on `launch`) so the workspace is a git repository (`makeGitWorkspace`), add a child titled `TASK-147: Task worker` in the workspace, and a child titled `TASK-148: Worktree worker` whose session lives in a `git worktree add` of the workspace, both linked to the lead in `orchestrationChildren`. Measure `getBoundingClientRect()` of `.session-row__model-mark`, `.session-row__workspace-icon` and `.session-row__time` on every child row as the scenario says. Verify it fails on the current code.
- [x] 1.2 In the same file add "the mark stays visible on hover and focus": a worktree child with a title longer than the sidebar can show; hover its row, then focus its `.session-row__select` with the pointer moved away; in both states check the conditions of the scenario "Mark on hover and focus". The test has no pinned step: a pinned child row is not nested under its parent and shows no mark. Verify it fails on the current code.

## 2. Move the mark

- [x] 2.1 In `apps/desktop/src/features/threads/sidebar.tsx` move the `session-row__model-mark` span, unchanged, out of `.session-row__title-line` to be the last child of `.session-row__select`, after the stage badge.
- [x] 2.2 In `apps/desktop/src/styles/sidebar.css` set the `.session-row__model-mark` `margin-left` to 0 and keep its size and colors.
- [x] 2.3 Verify that the whole `pnpm --filter @pi-gui/desktop run test:core:sidebar-model-mark` lane passes, including the two new tests (with the pinned step removed from "the mark stays visible on hover and focus"), and that `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/model-mark.spec.ts` passes.

## 3. Integration

- [x] 3.1 Run `pnpm --filter @pi-gui/desktop run test:core:sidebar-backlog-task`, `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge` and `openspec validate move-model-mark-to-trailing --strict`, and the baseline checks in `docs/ci-baseline.md`, and verify they pass.

## Review fix round 1

All edits are in `apps/desktop/tests/core/sidebar-model-mark.spec.ts`. No product code changes. No scenario wording changes: each fix makes a test check what its scenario already says.

- [x] R1.1 (finding: `|| m.mark` guard skips rows without a mark) In the test "the mark is centered with the trailing icons", delete the line `if (key === "none" || key === "kimi" || m.mark) {` and its closing `}`, and keep the body at loop level. So on every row in `keys`, `expect(m.mark, key).not.toBeNull()` and `expect(m.time, key).not.toBeNull()` run before any measurement, and the center and gap checks run on every row. Why it fails before the fix: today a branded row with no mark passes silently; after the fix the same row fails on `not.toBeNull()`. Prove it once by hand: temporarily render no mark for a Claude row (for example return `null` from the mark span when `mark === "claude"`), see the test fail, then revert.
- [x] R1.2 (finding: the two-line case is never checked) In the same test, inside the loop, when `key` is `"task"` or `"worktree"`, before the `row.evaluate` call, add:
  - `const taskLine = row.locator(".session-row__backlog-task");` then `await expect(taskLine).toHaveText(key === "task" ? "TASK-147" : "TASK-148");`. The fixture workspace has no backlog, so the ID renders as the plain span `.session-row__backlog-task`, not as the linked button.
  - Measure in the browser: `const below = await row.evaluate((node) => node.querySelector(".session-row__backlog-task")!.getBoundingClientRect().top >= node.querySelector(".session-row__title")!.getBoundingClientRect().bottom - 1);` and `expect(below, \`${key} task line\`).toBe(true);`. The 1px allows sub-pixel rounding.
    Why it fails before the fix: it does not fail on today's code, which renders the line correctly. It closes the gap: if the task-ID line stops rendering or moves onto the title line, the test now fails instead of measuring two one-line rows.
- [x] R1.3 (finding: focus is programmatic, not keyboard focus) In the test "the mark stays visible on hover and focus", replace `await row.locator(".session-row__select").focus();` with:
  - `const select = row.locator(".session-row__select");`
  - `await select.focus();` then `await window.keyboard.press("Shift+Tab");` then `await window.keyboard.press("Tab");`. The last key press moves focus back to the select button by keyboard, so Chromium sets `:focus-visible`.
  - `await expect(select).toBeFocused();`
  - `expect(await select.evaluate((node) => node.matches(":focus-visible")), "keyboard focus").toBe(true);`
    Then call `await check("focus");` as now. Keep `await window.mouse.move(0, 0);` before these lines. Why it fails before the fix: the reviewer's probe showed that programmatic focus after a mouse click gives `:focus-visible` false, so the new `:focus-visible` assertion fails on the old sequence and passes with the Tab sequence.
- [x] R1.4 Verify that `pnpm --filter @pi-gui/desktop run test:core:sidebar-model-mark` passes in full, then commit and push.
