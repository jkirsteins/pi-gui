# Tasks

Read design.md first. It fixes the names, files, styles and test setup used below.

**Setup.** This worktree has no `node_modules`. Run `pnpm install` at the repository root first. If `node_modules/electron/dist` is missing afterwards, run `node node_modules/electron/install.js`.

**Running checks inside a pi thread.** The thread inherits variables that break Electron tests. Every e2e "Verified by" command in the spec already starts with `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE`. Run the commands exactly as written. The e2e command builds the app first (`test:e2e:runner`).

Write each test first, run it and see it fail, then implement. Commit and push after each scenario passes.

## 1. Folder activity logic

- [x] 1.1 Write the test "folder activity counts waiting and running threads" in `apps/desktop/tests/unit/thread-groups.spec.ts`. Use the file's helpers. Build the threads of the unit scenario: an idle thread with an open question (`awaitingAnswer`, set the way the existing "a thread with an open question is marked as waiting, ahead of running" test does), a running thread, an idle lead with a running nested worker (via `link()`), an idle "[Done] Ship it" thread with an open question, a failed thread, an unseen thread, an idle "[Ready] Land it" thread and an idle thread. Take the folder's `threads` from `buildThreadSidebarModel(...).workspaceGroups`. Assert the three results of the scenario. Run it and see it fail.
- [x] 1.2 Add `FolderActivity` and `folderActivity()` to `apps/desktop/src/features/threads/thread-groups.ts` as in design.md decision 1. Verify with the scenario's command.

## 2. The switch and the folder row

- [x] 2.1 Create `apps/desktop/tests/core/collapsed-folder-activity.spec.ts` with the scene helper from design.md decision 6. The helper seeds three named sessions ("Asker", "Runner", "Sleeper") in one workspace and writes `ui-state.json` with the folder collapsed or expanded as each test needs. Add helpers: `enableFolderActivity(window)`, `startRun(harness, ref, runId)`, `endRun(harness, ref, runId)`, `ask(harness, ref)`, `nameStyle(window, workspacePath)` (returns `{ color, animationName, animationIterationCount }` of `.workspace-row__name`) and `warningColor(window)` (computed `color` of a probe span styled `color: var(--status-warning)`, appended to `document.body` and removed after reading). Locate the row with `.workspace-group[data-workspace-id="<path>"] .workspace-row`.
- [x] 2.2 Write the test "a running thread makes a collapsed folder name pulse until the run ends" for its scenario. Run it and see it fail.
- [x] 2.3 Create `apps/desktop/src/features/threads/folder-activity-preference.ts` as in design.md decision 2. In `WorkspaceFolderContent` (`apps/desktop/src/features/threads/sidebar.tsx`), add the attributes and the count as in design.md decision 3. Add the styles of design.md decision 4 to `apps/desktop/src/styles/sidebar.css`. Verify with the scenario's command.
- [x] 2.4 Write the test "a waiting and a running thread make a collapsed folder name amber and pulsing". Verify with the scenario's command.
- [x] 2.5 Write the test "an expanded folder shows no folder activity". Collapse the folder by clicking its `.workspace-row__select` button. Verify with the scenario's command.
- [x] 2.6 Write the test "with the switch off a busy collapsed folder looks as today". Do not call `enableFolderActivity`. Verify with the scenario's command.
- [x] 2.7 Write the test "reduced motion stops the folder pulse but keeps color and count". Call `window.emulateMedia({ reducedMotion: "reduce" })` before starting the threads. Verify with the scenario's command.

## 3. Settings

- [x] 3.1 Write the test "the folder activity switch is off by default, turns the feature on and survives a restart". Open Settings with `desktopShortcut(",")`, click "Experimental features" in `getByTestId("settings-surface")`, and find the switch with `getByRole("switch", { name: "Show activity on collapsed folders" })`. Close Settings with Escape. Restart by closing the harness and launching again with the same `userDataDir`, as the spec layout setting test in `tests/core/approval-spec-layout.spec.ts` does. Run it and see it fail.
- [x] 3.2 Add the switch row and the three English keys as in design.md decision 5. Verify with the scenario's command.
- [x] 3.3 Write the test "searching settings for folder activity finds the experimental page". Open Settings with `desktopShortcut(",")`. Use `surface.getByLabel("Search settings")` and `surface.getByRole("navigation", { name: "Settings sections" })`, as `tests/core/settings-general.spec.ts` does. For each of "folder", "collapsed" and "activity", fill the search and expect `nav.getByRole("button")` to have text `["Experimental features"]`. Run it and see it fail (no section matches these words today).
- [x] 3.4 Add `"folder"`, `"collapsed"` and `"activity"` to the experimental section's keywords in `settings-sections.tsx`. Verify with the scenario's command.

## 4. Final checks

- [x] 4.1 Run every "Verified by" command of this change, `openspec validate collapsed-folder-activity --strict`, and `pnpm check` (format, lint, architecture, typecheck, baseline tests; see `docs/ci-baseline.md`). Verify they all pass.
- [x] 4.2 Run the existing sidebar specs that touch folder rows and status marks, with the same `env -u ...` prefix and `test:e2e:runner`: `apps/desktop/tests/core/sidebar-child-activity.spec.ts`, `apps/desktop/tests/core/sidebar-layout.spec.ts` and `apps/desktop/tests/core/workspace-icon.spec.ts`. Verify they still pass.

## Review fix round 1

Findings from "Review of PR #66" in `.pi/task/review-log.md`, at head `448e8bca`. All four are accepted. Each fix below was tried in a copy of the PR code: the strengthened test passes on the fixed code and fails on the faulty code or mutant named. Scenario wording changed for all four; the spec already holds the new wording. Use the same `env -u ...` e2e command form as the spec's "Verified by" lines. All test names stay the same.

- [x] R1.1 Finding 1: the count drops to a second line. Cause: `.workspace-row__select` is a grid with one column (`minmax(0, 1fr)`), or two with a project icon (`16px minmax(0, 1fr)`), so the count becomes a new grid row. `flex-shrink` and `margin-left` on the count do nothing there.
  - Fix in `apps/desktop/src/styles/sidebar.css`: replace the `.workspace-row__activity-count` rule with these two rules, in this order, placed after the `@keyframes folder-name-pulse` block (they must come after `.workspace-row__select:has(.workspace-row__project-icon)` in the file, which they already do):

    ```css
    .workspace-row__select:has(.workspace-row__activity-count) {
      grid-template-columns: none;
      grid-auto-flow: column;
      grid-auto-columns: auto;
      justify-content: start;
      column-gap: 6px;
    }

    .workspace-row__activity-count {
      font-size: 11px;
      font-variant-numeric: tabular-nums;
      color: var(--muted);
    }
    ```

    The absolutely positioned `.workspace-row__icon` takes no grid cell. The project icon, the name and the count each get one auto column. The name column shrinks below its text width because `.workspace-row__name` has `min-width: 0`, so a long name still ends with an ellipsis and the count stays visible. Do not change `sidebar.tsx`.

  - Test in `apps/desktop/tests/core/collapsed-folder-activity.spec.ts`:
    1. Give `prepare()` a third parameter `icon = false`. When it is true, run `await mkdir(join(workspacePath, "build"))` and `await writeTinyPng(join(workspacePath, "build", "icon.png"))` before seeding sessions. Import `mkdir` from `node:fs/promises` and `writeTinyPng` from `../helpers/electron-app`.
    2. Add a helper `countPlacement(scene)` that evaluates on `folderRow(scene).locator(".workspace-row__select")` and returns `{ dy, gap, countRight, buttonRight }`. Take `getBoundingClientRect()` of `.workspace-row__name` (the element, not a text range), of `.workspace-row__activity-count` and of the button. `dy` is the absolute difference of the name's and the count's vertical centers. `gap` is `count.left - name.right`. `countRight` is `count.right` and `buttonRight` is `button.right`.
    3. Rewrite the test "a waiting and a running thread make a collapsed folder name amber and pulsing" as a loop over `for (const icon of [false, true])` inside the one test, with `test.setTimeout(150_000)`. Each pass opens its own scene with `launch(await prepare(icon ? "both-icon" : "both", true, icon))` and closes it in `finally`. When `icon` is true, first wait for `folderRow(scene)` to have `data-project-icon="shown"`; when false, expect `.workspace-row__project-icon` count 0. Keep the existing assertions. Then add: `dy < 3`, `gap >= 0`, `gap <= 8`, `countRight <= buttonRight`.
  - Evidence: on the PR's CSS this check gave `dy` 14 to 14.5 and `gap` -98, so it fails. With the fix it gave `dy` 0 and `gap` 6, with and without the icon, and the name was truncated (91 px and 69 px wide).
  - Verified by the scenario "A waiting thread and a running thread make the name amber and pulsing".

- [x] R1.2 Finding 2: the running-only test does not check that the pulse repeats, and it does not check the waiting attribute after the run ends.
  - Fix in the test "a running thread makes a collapsed folder name pulse until the run ends": after `expect(busy.animationName).toBe("folder-name-pulse");` add `expect(busy.animationIterationCount).toBe("infinite");`. After `await endRun(...)` and the existing `not.toHaveAttribute("data-folder-running", /.*/)`, add `await expect(row).not.toHaveAttribute("data-folder-waiting", /.*/);`. No product code change.
  - Evidence: with the pulse set to one iteration, the test now fails ("infinite" expected, "1" received). With `data-folder-waiting="false"` rendered instead of no attribute, it now fails.
  - Verified by the scenario "A running thread makes the name pulse until its run ends".

- [x] R1.3 Finding 3: the switch-off test waits a fixed 500 ms, then makes only negative checks. They can pass before the renderer has the new state. This breaks the rule in `apps/desktop/tests/AGENTS.md` to wait on the app's real state.
  - Fix in the test "with the switch off a busy collapsed folder looks as today": delete `await scene.window.waitForTimeout(500);`. In its place, after `startRun` and `ask`: call `enableFolderActivity(scene.window)`; expect the row to have `data-folder-waiting="true"` and `data-folder-running="true"`, and the count to read "2". Then remove the choice with `scene.window.evaluate(() => { window.localStorage.removeItem("pi-gui:collapsed-folder-activity"); window.dispatchEvent(new Event("pi-gui:folder-activity-change")); })`. Keep the existing negative checks and the style comparison after that. The positive checks prove the renderer holds both thread states. The negative checks then can only pass once the renderer drops the activity for the switch. No product code change.
  - Evidence: the new test passes on the PR code. With a mutant that ignores the switch (`useFolderActivity() || true`), it fails on `data-folder-waiting="true"`.
  - Verified by the scenario "With the switch off a busy collapsed folder looks as today".

- [x] R1.4 Finding 4: the switch test starts the run only after leaving Settings. So it does not prove that turning the switch on shows a run that was already active.
  - Fix in the test "the folder activity switch is off by default, turns the feature on and survives a restart": move `await startRun(first, "run-1");` to the start of the first `try` block, before `openSwitch`. Send no thread event after leaving Settings. Keep every other assertion. No product code change.
  - Evidence: the reviewer's version of this order fails on a mutant that ignores runs started before the switch is on, and passes on the PR code. The moved test passes on the PR code here too.
  - Verified by the scenario "The switch is off by default, turns the feature on and survives a restart".

- [x] R1.5 Run every "Verified by" command of this change, then `openspec validate collapsed-folder-activity --strict` and `pnpm check`. Verify they all pass. Commit and push.

No finding is refuted.

## Review fix round 2

One finding is open: the switch-off check, "with the switch off a busy collapsed folder looks as today". It is refuted. No code, test or scenario change. Nothing for the implementer to do in this round.

- Finding 3 (round 1 verdict: the check still passes on the delayed-leak mutant): REFUTED.
  - What the finding claimed: the negative checks can pass before the renderer has applied both thread events. The round 1 fix closes this. The test now waits until the row shows `data-folder-waiting="true"`, `data-folder-running="true"` and the count "2". So the renderer holds both thread states before the stored choice is removed. After the removal, the attributes are present until the renderer applies the switch, so the negative checks cannot pass early.
  - What the delayed-leak mutant does: it hides the activity when the switch goes off, then shows it again 1.5 s later on its own timer, with no new input. That is a bug that appears at a later time with nothing to trigger it. It is not a renderer that has not yet applied the events. No test can rule out such a leak without waiting longer than the timer. That would be a fixed sleep, and `apps/desktop/tests/AGENTS.md` line 28 forbids it ("Wait on the app's real state").
  - Evidence, from a scratch copy of the PR head `a7179eed` at `/tmp/cfa-fix2`. The mutants are in `/tmp/cfa-mutants`, with one log per run. Each run ran the current test and also a candidate rewrite, "R2". R2 never touches the switch. It expands the collapsed folder, waits until the Runner and Asker rows show `data-sidebar-indicator` "running" and "waiting", collapses the folder again, and then makes the same negative checks.

    | Variant of `sidebar.tsx`                                                                    | Current test | Candidate R2 |
    | ------------------------------------------------------------------------------------------- | ------------ | ------------ |
    | PR code                                                                                     | exit 0       | exit 0       |
    | always-on (ignores the switch)                                                              | exit 1       | exit 1       |
    | late-data (the folder gets thread updates 1.5 s late and ignores the switch)                | exit 1       | exit 1       |
    | delayed-leak (leaks 1.5 s after the switch is off; rebuilt from the reviewer's description) | exit 0       | exit 0       |
    | output-timer (leaks 1.5 s after the thread data changes)                                    | exit 0       | exit 0       |

    The reviewer's mutant source is not in their evidence folder. The rebuilt delayed-leak mutant behaves the same as theirs: the reviewer's `pr66-review-r1-off.spec.ts` exits 0 on it, and it sees both attributes and the count "2" after all the official checks have passed.

  - Why no rewrite: R2, the positive check proposed with the expanded thread rows, scores the same as the current test on every variant. It would also need a new scenario wording and another approval. So the current test and the approved wording stay.
