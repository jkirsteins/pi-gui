# Tasks

## 1. Pinned tools and packaging

- [x] 1.1 Create `apps/desktop/bundled-tools/` as in D1: `package.json` with `@fission-ai/openspec` 2.3.0 and `backlog.md` 1.57.4 (exact versions), `.npmrc` with `node-linker=hoisted`, and `pnpm-lock.yaml` from `pnpm install --ignore-workspace` in that folder. Add the `build:bundled-tools` script, run it at the end of `build:deps`, and run it in `scripts/dev.mjs` before the watchers start. Verify `git diff --stat pnpm-lock.yaml` shows no change to the root lockfile.
- [x] 1.2 Add the `extraResources` entry from D2 to `apps/desktop/electron-builder.yml`.
- [x] 1.3 Write `apps/desktop/tests/production/packaged-bundled-tools.spec.ts` with the test "the packaged app carries the pinned openspec and backlog for its platform", and add the `test:prod:packaged-bundled-tools` script in the style of `test:prod:packaged-claude-bridge`. The test reads the pins from `apps/desktop/bundled-tools/package.json`, checks each is an exact `x.y.z` version, and reads `tools/node_modules` under the packaged app's resources path. Verify with the scenario's command. Commit this change folder with this first scenario.

## 2. Lifecycle plugin

- [x] 2.1 Write `plugins/lifecycle/test/lifecycle-tools.test.ts` with the test "the lifecycle runs openspec and backlog through the commands it is given". Use a recording `Exec` that passes `git` through and answers the tool programs with stand-ins, as `plugins/lifecycle/test/lifecycle-setup.test.ts` does. Drive the design gate, lifecycle setup, backlog setup and backlog MCP registration as the existing plugin tests drive them. Verify it fails before 2.2.
- [x] 2.2 Implement the plugin part of D4: `env` in `Exec` options and `nodeExec`, `ToolCommand`, `withTools`, `LifecycleOptions.tools`, one `exec` inside `lifecycle()`, and `registerBacklog` without `bash -lc` when tools are given. Verify with the scenario's command and `pnpm --dir plugins/lifecycle test`.

## 3. Desktop

- [x] 3.1 Add `apps/desktop/electron/bundled-tools.ts` (D3 and the launcher writer from D5). In `main.ts`, resolve the tools with the test-mode rule in D6, write the launchers and put `<userData>/bin` first on `PATH` before anything starts (D5). Pass the tools to `createLifecycleBuiltin`, to `BacklogOwner` and to `SharedMcpServers` (D4). Delete `apps/desktop/electron/mcp/resolve-backlog.ts`.
- [x] 3.2 Add the test "a thread runs the bundled openspec and backlog before other copies on PATH" to `packaged-bundled-tools.spec.ts`. Launch the packaged app with `PI_APP_TEST_BUNDLED_TOOLS=1`, `PI_APP_TEST_EXACT_PATH=1` and a `PATH` that starts with a folder of stand-in `openspec` and `backlog` scripts that print `stand-in` and exit 1. Send the `!` command and read the Shell card, as `apps/desktop/tests/core/composer-shell-commands.spec.ts` does. Verify with the scenario's command.
- [x] 3.3 Add the test "setup from the card runs the bundled openspec" to `apps/desktop/tests/core/lifecycle-setup-offer.spec.ts`. Launch with `PI_APP_TEST_BUNDLED_TOOLS=1`, `PI_APP_TEST_EXACT_PATH=1` and a stand-in `openspec` first on `PATH` that appends to a log file and exits 1. Pick the setup option, then check the new commit in the primary checkout adds `openspec/config.yaml` and the log file is empty or missing. Verify with the scenario's command.
- [x] 3.4 Add the test "the backlog view runs the bundled backlog" to `apps/desktop/tests/core/backlog-viewer.spec.ts`. Make the backlog with the real binary from `apps/desktop/bundled-tools/node_modules` (`backlog init`, then `backlog task create "Bundled task"`), and launch with `PI_APP_TEST_BUNDLED_TOOLS=1`, `PI_APP_TEST_EXACT_PATH=1` and a failing stand-in `backlog` first on `PATH`. Verify with the scenario's command, and that the other tests in that file still pass.
- [x] 3.5 Add the test "a thread's backlog tools run the bundled backlog" to `apps/desktop/tests/core/shared-mcp-servers.spec.ts`. Use the scripted model of that file to call the backlog server's `task_list` tool in a repository whose backlog was made as in 3.4, with the same launch settings and a stand-in that logs its runs. Verify with the scenario's command.

## 4. Checks

- [x] 4.1 Run `pnpm lint`, `pnpm check:architecture`, `pnpm typecheck` and `pnpm test:baseline`, and confirm they pass.
- [x] 4.2 Run `pnpm --filter @pi-gui/desktop run package:dir`, then `node apps/desktop/scripts/assert-packaged-runtime-deps.mjs`, and confirm it reports no mismatch beyond those it reports on the base branch.
- [x] 4.3 Run every scenario's `Verified by` command and report each result in the PR.

## Review fix round 1

All six findings are accepted. The contract changed: scenarios 1, 3, 4, 5 and 6 of `specs/bundled-cli-tools/spec.md` are reworded (their `Verified by` commands and test names did not change). Design D5 now says the launchers are written only after the single-instance lock. Commit those spec and design edits together with R1.2 to R1.6.

- [x] R1.1 Only the instance that holds the single-instance lock writes the launchers (finding 1, `main.ts`).
  - Cause: in `apps/desktop/electron/main.ts`, the block that starts `let bundledTools: BundledTools | undefined;` writes the launchers and changes `PATH` before `const hasSingleInstanceLock = app.requestSingleInstanceLock();`. A second launch on the same profile rewrites the running app's launchers, then exits.
  - Fix: move the whole `bundledTools` block so it comes directly after the `if (!hasSingleInstanceLock) { ... app.exit(0); }` block. Change its condition to `if (hasSingleInstanceLock && (!process.env.PI_APP_TEST_MODE || process.env.PI_APP_TEST_BUNDLED_TOOLS === "1"))`. Change nothing else in it. `bundledTools` stays `undefined` in a duplicate, which never reaches the `whenReady` work that reads it.
  - Test: new file `apps/desktop/tests/core/bundled-tools-launchers.spec.ts` with the test "a second launch leaves the running app's launchers alone". Follow `apps/desktop/tests/core/settings-general.spec.ts` ("ignores persisted multiple app instance opt-in ..."):
    1. `launchDesktop(userDataDir, { initialWorkspaces: [workspace], testMode: "background", envOverrides: { PI_APP_TEST_BUNDLED_TOOLS: "1" } })`, then wait for the window and poll `app.hasSingleInstanceLock()` until it is true.
    2. Check that `<userDataDir>/bin/openspec` and `<userDataDir>/bin/backlog` exist. Overwrite both with `#!/bin/sh\necho sentinel\n`.
    3. `spawnDesktopProcess(userDataDir, ...)` with the same options, and wait for it to exit with `{ code: 0, signal: null }` (use the `waitForProcessExit` pattern of that file).
    4. Read both files and expect each still to be `#!/bin/sh\necho sentinel\n`.
  - Why it fails before the fix: the second process writes the launchers before it asks for the lock, so both files hold launcher text again.
  - Add `"test:core:bundled-tools-launchers": "pnpm build && node scripts/run-core-spec.mjs apps/desktop/tests/core/bundled-tools-launchers.spec.ts"` to `apps/desktop/package.json`. Verify with `pnpm --filter @pi-gui/desktop run test:core:bundled-tools-launchers -g "a second launch leaves the running app's launchers alone"`. This is a regression test, not a scenario.

- [x] R1.2 The packaging check runs the packaged files (finding 2, `packaged-bundled-tools.spec.ts`).
  - In "the packaged app carries the pinned openspec and backlog for its platform", extend the `electronApp.evaluate` callback. Require `node:child_process` through `process.mainModule!.require`, as `fs` is required there. Then also return:
    - `openspecRuns`: `execFileSync(process.execPath, [path.join(modules, "@fission-ai", "openspec", "bin", "openspec.js"), "--version"], { encoding: "utf8", env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", OPENSPEC_NO_UPDATE_CHECK: "1" } }).trim()`
    - `backlogRuns`: `execFileSync(path.join(modules, \`backlog.md-${os}-${process.arch}\`, process.platform === "win32" ? "backlog.exe" : "backlog"), ["--version"], { encoding: "utf8" }).trim()`, with `os` computed inside the callback as `process.platform === "win32" ? "windows" : process.platform`.
  - Expect `openspecRuns` to be `openspecPin` and `backlogRuns` to be `backlogPin`. Keep the existing assertions.
  - Why it now catches the bug: with only manifests in the folder, `execFileSync` throws ENOENT and the test fails. Do not run a mutation for this one: it would need a second packaging run. Verify with the scenario 1 command.

- [x] R1.3 to R1.6 share one test helper. Add to `apps/desktop/tests/helpers/electron-app.ts`:

  ```ts
  /** Replaces the app's `<userData>/bin` launchers with the given scripts, so a bare tool name runs them. */
  export async function replaceToolLaunchers(
    harness: DesktopHarness,
    scripts: { readonly openspec?: string; readonly backlog?: string },
  ): Promise<void>
  ```

  It reads the profile with `harness.electronApp.evaluate(({ app }) => app.getPath("userData"))`. For each given name it throws `Error("No <name> launcher at <file>")` when `<userData>/bin/<name>` does not exist. Otherwise it writes the script and runs `chmod 0o755`. Call it after the first window is up and before the step under test. The launchers are written before any window opens, so nothing rewrites them later.

- [x] R1.3 Setup-card check (finding 3, `lifecycle-setup-offer.spec.ts`).
  - In "setup from the card runs the bundled openspec", call `replaceToolLaunchers(harness, { openspec: <the same logging stand-in text written to stand-ins/openspec> })` before the option is clicked. Keep every existing assertion. The empty log now means no stand-in ran, the launcher included.
  - Prove it: temporarily change `createLifecycleBuiltin(..., bundledTools)` in `main.ts` to pass `undefined`, so setup runs a bare `openspec`. Run the scenario 3 command and see it fail. Restore it, and see it pass.

- [x] R1.4 Leading backlog arguments (finding 4, `plugins/lifecycle/test/lifecycle-tools.test.ts`).
  - Set `TOOLS.backlog.args` to `["--bundled-backlog-arg"]`.
  - Change `assert.deepEqual(mcp.args, ["mcp", "start"])` to `assert.deepEqual(mcp.args, ["--bundled-backlog-arg", "mcp", "start"])`.
  - Change the two `call.args[0] === "init"` and `call.args[0] === "config"` checks to `call.args[1]`.
  - In the final `for (const call of backlogCalls)` loop, also `assert.equal(call.args[0], "--bundled-backlog-arg")`.
  - The `recorder` stand-in keys on `args.includes("init")`, so it needs no change.
  - Prove it: temporarily make `withTools` in `plugins/lifecycle/src/exec.ts` pass `args` instead of `[...tool.args, ...args]`, and see the test fail. Restore it. Then temporarily set the `leadingArgs = tools.backlog.args` line in `registerBacklog` (`plugins/lifecycle/extensions/lifecycle.ts`) to `[]`, and see the test fail. Restore it.

- [x] R1.5 Backlog view check (finding 5, `backlog-viewer.spec.ts`).
  - In "the backlog view runs the bundled backlog", before `openBacklog(window)`, call `replaceToolLaunchers(harness, { backlog: await readFile(join(fixture.fakeBinDir, "backlog"), "utf8") })`. The fake logs to `PI_FAKE_BACKLOG_LOG` and fails with `failWith`, so the existing `readFakeBacklogCalls(fixture)` assertion now covers the launcher too.
  - Prove it: temporarily remove `command: bundledTools?.backlog,` from the `BacklogOwner` options in `main.ts`, so the view runs a bare `backlog`. Run the scenario 5 command and see it fail. Restore it.

- [x] R1.6 MCP check (finding 6, `shared-mcp-servers.spec.ts`).
  - In "a thread's backlog tools run the bundled backlog", right after `await harness.firstWindow()` and before `createNamedThread`, call `replaceToolLaunchers(harness, { backlog: <the same logging stand-in text written to stand-ins/backlog> })`. The hub starts the backlog server only when the thread uses it, so a bare `backlog` resolves to the replaced launcher then. Keep the existing assertions.
  - Prove it: temporarily set `resolveBacklog: async () => "backlog"` in `main.ts`. Run the scenario 6 command and see it fail. Restore it.

- [x] R1.7 Run the six scenario commands, the R1.1 command, `pnpm --dir plugins/lifecycle test`, `pnpm lint` and `pnpm typecheck`. Commit the spec and design edits with these fixes, push, and report each result.
