# Tasks

Read `design.md` first. It names every file, function, signature and test hook. Write each test first and see it fail, then make it pass. Commit and push after each scenario that passes. Run `pnpm install` once in the worktree before the first test.

Title each test exactly as the `--grep` or `-g` text of its scenario's "Verified by" line, in lower case. Run the core commands with the `env -u ...` prefix shown in the spec, because this thread runs inside a pi runtime.

## 1. Contract

- [x] 1.1 Add `apps/desktop/contracts/project-runs.ts` (design Decision 2). Add `"run"` to `AppView`, `scriptRuns` and `selectedRunId` to `DesktopAppState` and `createEmptyDesktopAppState`, and `selectedRunId` to `DesktopAppViewState`. Add the `desktopIpc` channels and `PiDesktopApi` methods of Decision 2. Verify with `pnpm --filter @pi-gui/desktop run typecheck` after stubbing what the compiler asks for.

## 2. Discovery

- [x] 2.1 Write `apps/desktop/tests/unit/project-scripts.spec.ts` with "scripts come from the root, the pnpm workspace packages and the makefile" and "pnpm is used when the folder says so, npm otherwise". Then add `apps/desktop/electron/project-runs/script-discovery.ts` (Decision 3). Verify both scenarios' commands pass.

## 3. Run owner

- [x] 3.1 In `terminal-service.ts`, export `resolveTerminalShell` and `buildTerminalEnv` (Decision 5) without changing the terminal's behaviour. Verify with `pnpm --filter @pi-gui/desktop run typecheck`.
- [x] 3.2 Write `apps/desktop/tests/unit/script-run-owner.spec.ts` with "the run owner runs no git command and labels a subfolder project". Then add `branch-label.ts` (Decision 4), `shell-environment.ts` (Decision 5) and `script-run-owner.ts` with `start` (Decision 6). Verify the scenario's command passes.
- [x] 3.3 Write "a process that ignores sigterm is killed after the grace time". Implement stop and the run end (Decision 6). Verify the scenario's command passes, then run the file with `--repeat-each 5` to check the timing is stable.
- [x] 3.4 Write "saved runs and logs are bounded". Implement the output and log (Decision 6) and `script-run-store.ts` (Decision 7). Update `scripts/state-owner-boundary.test.mjs` as Decision 7 says. Verify the scenario's command and `node --test scripts/state-owner-boundary.test.mjs` pass.

## 4. Main wiring

- [x] 4.1 Wire the owner into `DesktopAppStore`, `register-desktop-ipc.ts`, `preload.ts` and `main.ts` (Decisions 2 and 8). Carry `selectedRunId` through `WindowOwner` and `projectStateForView`, and save `"run"` as `"threads"` in `persistUiState` (Decisions 8 and 11). Verify with `pnpm --filter @pi-gui/desktop run typecheck` and `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/desktop-app-state.spec.ts apps/desktop/tests/unit/startup-selection.spec.ts apps/desktop/tests/unit/persisted-data.spec.ts`.

## 5. Sidebar, menu and run view

- [x] 5.1 Add the script `test:core:project-runs` to `apps/desktop/package.json` and create `apps/desktop/tests/core/project-runs.spec.ts` with the shared `setUp()`, the helpers and the teardown of Decision 14. Write "the menu lists, searches and pins the scripts". Build the Run button and menu (Decision 12) and the pins (Decision 7). Verify the scenario's command passes.
- [x] 5.2 Write "a script runs in the project folder and its row appears under the project". Build the `rows` model in `thread-groups.ts`, `ScriptRunRow` (Decision 12) and a first `ScriptRunView` (Decision 13). Verify the scenario's command passes.
- [x] 5.3 Write "rows show running, succeeded, failed and stopped runs". Finish the marks, `run-row-time`, Stop and Archive, the Archived section and time grouping (Decision 12). Verify the scenario's command passes.
- [x] 5.4 Write "selecting a run row opens its output with colours". Finish the run view header and body and the selection rules (Decisions 11 and 13). Verify the scenario's command passes.
- [x] 5.5 Write "an active script shows stop and show instead of run". Finish the Running section, Stop and Show in the menu, and the owner's duplicate refusal (Decisions 6 and 12). Verify the scenario's command passes.

## 6. Environment, stop, lifetime, notifications, restart

- [x] 6.1 Write "a run sees the shell's environment and gets no input". Make it pass (Decision 5). Verify the scenario's command passes.
- [x] 6.2 Write "stop from the menu, the row and the view ends the script and its child". Make it pass. Verify the scenario's command passes.
- [x] 6.3 Write "a run keeps running after its window closes and every runtime crashes". Make it pass. Verify the scenario's command passes.
- [x] 6.4 Write "quit asks, cancel keeps the run, quit stops it". Add the quit prompt (Decision 9). Verify the scenario's command passes, and `apps/desktop/tests/core/app-lifecycle.spec.ts` through `test:e2e:runner` with the same prefix.
- [x] 6.5 Write "success and failure notify, a stop does not". Add `notifyScriptRunEnded` (Decision 10). Verify the scenario's command passes, and `sh -c '! grep -n -w -i -E "lead|implementer|reviewer|babysitter|verifier|monitor|stage" apps/desktop/electron/platform/notification-manager.ts'` passes.
- [x] 6.6 Write "output and result are shown after a restart", including the step that quits with the run view open. Make it pass (Decision 8). Verify the scenario's command passes.

## 7. Integration

- [ ] 7.1 Run every "Verified by" command of this change, `pnpm --filter @pi-gui/desktop run test:core:project-runs` with the `env -u ...` prefix, the core specs that touch the sidebar and selection (`sidebar-hierarchy`, `sidebar-recency`, `sidebar-folder-collapse`, `workspace-menu`, `archive`, `multi-window`, `notifications`, `quiet-notifications`, `integrated-terminal`, `persistence`) through `test:e2e:runner` with the same prefix, `openspec validate project-actions --strict`, and `pnpm check`. Verify they all pass.
- [ ] 7.2 Review the diff for unused code, duplicate paths and abstractions the design does not name. Check that no file under `packages/` changed. Simplify, rerun the affected checks, commit and push.
