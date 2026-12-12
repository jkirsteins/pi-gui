# Proposal

## Why

pi-gui's task lifecycle needs two command-line tools: `openspec` (npm `@fission-ai/openspec`) and `backlog` (npm `backlog.md`). Today every user installs them by hand. On a machine without them the lifecycle fails late: the design gate's `openspec validate` fails, lifecycle setup stops at `openspec init`, and backlog setup, the backlog MCP server and the Backlog view do not work. Machines also drift: a user's copy can be older or newer than the one the bundled skills and gates were written for. pi-gui already ships pinned copies of the Claude bridge and `chrome-devtools-mcp`. It should ship these two the same way.

## What Changes

- The packaged app ships pinned copies of OpenSpec 2.3.0 and Backlog.md 1.57.4. The pins live in a small install folder, `apps/desktop/bundled-tools/`, with its own lockfile. Only the Backlog.md binary for the app's own platform and CPU is shipped.
- `openspec` runs with the app's own Electron as Node (`ELECTRON_RUN_AS_NODE=1`), as `chrome-devtools-mcp` already does. `backlog` runs as its prebuilt standalone binary.
- The app runs the bundled copies itself, by absolute path, not through `PATH`: lifecycle setup (`openspec --version`, `openspec init`), the gates (`openspec validate`), backlog setup (`backlog init`, `backlog config set`), the shared backlog MCP server (`backlog mcp start`) and the Backlog view.
- At startup the app writes two small launcher scripts, `openspec` and `backlog`, into `<userData>/bin` and puts that folder first on the app's `PATH`. So every thread's shell runs the bundled copies before any other copy.
- The login-shell lookup of `backlog` (`bash -lc "command -v backlog"`) is removed from the app.
- Plain pi (the lifecycle plugin without pi-gui) and test mode keep today's behaviour: bare `openspec` and `backlog` from `PATH`. A test opts in with `PI_APP_TEST_BUNDLED_TOOLS=1`, like `PI_APP_TEST_CLAUDE_BRIDGE=1`.
- No MCP server for OpenSpec and no new lifecycle tools that wrap `openspec`. The AI keeps using the `openspec` CLI the bundled skills are written for.

## Capabilities

### New Capabilities

- `bundled-cli-tools`: the pinned `openspec` and `backlog` that pi-gui ships, how the app runs them, and how threads find them first.

### Modified Capabilities

None. Existing scenarios stay true: main still resolves the backlog executable itself (`shared-mcp-servers`), the lifecycle still reports how to install a missing `openspec` in plain pi (`lifecycle-setup`), and the Backlog view still shows its "CLI missing" hint when no `backlog` can run (`backlog-viewer`, in test mode).

## Impact

- New: `apps/desktop/bundled-tools/` (`package.json`, `.npmrc`, `pnpm-lock.yaml`), `apps/desktop/electron/bundled-tools.ts`.
- Changed: `apps/desktop/package.json` (install script, prod test script), `apps/desktop/scripts/dev.mjs`, `apps/desktop/electron-builder.yml` (extra resource), `apps/desktop/electron/main.ts`, `apps/desktop/electron/platform/backlog/backlog-owner.ts`, `apps/desktop/electron/extensions/lifecycle-builtin.ts`, `plugins/lifecycle/src/exec.ts`, `plugins/lifecycle/src/factories.ts`, `plugins/lifecycle/extensions/lifecycle.ts`.
- Removed: `apps/desktop/electron/mcp/resolve-backlog.ts`.
- Size: the macOS app grows by about 128 MB on disk and about 50 MB compressed. The Backlog.md binary is 102 MB of that.
- Platforms: the spikes ran on macOS arm64. CI runs the core tests on Linux x64 too. Windows gets the same code (launchers for Git Bash, `backlog.exe`), but no check in this change runs on Windows.
