# Tasks

## 1. Fixtures and test scaffolding

- [x] 1.1 Add a checked-in script under `apps/desktop/tests/fixtures/backlog-viewer/` that builds the fixture backlogs with the real `backlog` CLI (1.57.4) in a temporary folder and captures `task list --json`, `task view <ID> --json` for every task, and `config get statuses` into JSON/text files in that fixture folder. Fixture "alpha": TASK-1 (To Do, description only), TASK-2 (To Do, high, labels ui/sidebar/a11y, 1 of 3 criteria checked, depends on TASK-1), TASK-3 (In Progress, every field, two comments, plan, notes, final summary, two references, one checked and one unchecked criterion), TASK-4 (In Progress, description `Before <img src=x onerror="window.__backlogXss=1"> after`), TASK-5 (To Do, low), two Done tasks, mixed priorities for the sort scenario. Fixture "beta": a few tasks with different titles. Run it and commit its output.
- [ ] 1.2 Add a fake `backlog` executable helper in `apps/desktop/tests/helpers/` that serves those captured files from the calling repository's `backlog/` folder, logs each call's cwd and arguments to a file named by an environment variable, and fails with a given stderr text when told to. Add a helper that builds the alpha/beta/gamma repositories (plus a pi-gui worktree of alpha whose `backlog/` holds different data) and launches the app with the fake first on PATH and `PI_APP_TEST_EXACT_PATH=1`. Reuse `tests/helpers/electron-app.ts`; do not add a second harness.
- [ ] 1.3 Add the script `test:core:backlog-viewer` to `apps/desktop/package.json`, modelled on `test:core:sidebar-backlog-task`, pointing at `apps/desktop/tests/core/backlog-viewer.spec.ts`.

## 2. Main process: reading the backlog

- [x] 2.1 Write `apps/desktop/tests/unit/backlog-cli.spec.ts` first with the tests "parses output captured from backlog 1.57", "refuses an unknown schema version" and "rejects unknown repositories and malformed task ids"; confirm they fail.
- [x] 2.2 Add the backlog adapter under `apps/desktop/electron/platform/backlog/`: parse and validate the CLI output into browser-safe contract types in `apps/desktop/contracts/`, run `backlog` with `execFile` and fixed arguments in the repository's primary checkout, map ENOENT to "not found" and other failures to their stderr, and list repositories (root workspaces, backlog presence, counts). Register the IPC requests through the existing validated registration and expose them in preload. Make the unit tests pass.
- [ ] 2.3 Add the debounced recursive watcher on the shown repository's `backlog/` folder and the change event to the renderer.

## 3. Renderer: view model

- [ ] 3.1 Write `apps/desktop/tests/unit/backlog-view-model.spec.ts` first with the tests "groups by configured status order and sorts by ordinal", "sorts by every sort option", "groups by priority milestone and none", "search matches id title and label", "linked threads are matched by the id in the title" and "backlog styles use only defined theme variables" (modelled on the theme-variable test in `tests/unit/sidebar-stage-badge.spec.ts`); confirm they fail.
- [ ] 3.2 Implement the pure view model under `apps/desktop/src/features/backlog/` and make those tests pass (the styles test passes once 4.1 adds `backlog.css`).

## 4. Renderer: Backlog view

- [ ] 4.1 Add the `"backlog"` app view, the sidebar "Backlog" navigation item (shown only when a repository has a backlog), and the Backlog view: header with repository picker, toolbar (search, sort menu with grouping and "Show done tasks", list/board toggle), list layout, board layout, detail panel, empty/error/not-found states, keyboard navigation, and `apps/desktop/src/styles/backlog.css` with opaque menu surfaces. Match the prototype screenshots in `openspec/changes/backlog-viewer/prototype/` (the "another-repo" picker entry there is illustrative). Persist layout, sort, grouping and show-done in `localStorage`.
- [ ] 4.2 Add "Start thread" / "New thread" (open New thread for the repository with the prompt "Pick up <ID>: <title>") and "Open thread" (select the newest linked thread).
- [ ] 4.3 Add the top-bar task chip for threads whose title carries a task ID, and turn the sidebar row's task ID into its own button labelled "Open <ID> in Backlog" when the repository has a backlog, keeping the `.session-row__backlog-task` class and text.

## 5. Core Electron tests

- [ ] 5.1 Write `apps/desktop/tests/core/backlog-viewer.spec.ts` with every core test named in `specs/backlog-viewer/spec.md` and `specs/sidebar-backlog-task/spec.md`, driving the visible UI. Make each scenario command pass.

## 6. Checks

- [ ] 6.1 Run `pnpm check`, `pnpm --filter @pi-gui/desktop run test:core:sidebar-backlog-task`, `pnpm --filter @pi-gui/desktop run test:core:sidebar-stage-badge` and the stage-title unit tests, and confirm they pass. Report any failure that also fails on base `jk`.
- [ ] 6.2 Launch the built app against this repository's real backlog with the real `backlog` CLI, open the Backlog view, and save screenshots of the list with a task's comments open, the board, the repository picker and Start thread to `.artifacts/backlog-viewer/`.
