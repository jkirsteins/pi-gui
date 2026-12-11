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
