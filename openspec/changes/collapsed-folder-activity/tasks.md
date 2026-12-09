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
