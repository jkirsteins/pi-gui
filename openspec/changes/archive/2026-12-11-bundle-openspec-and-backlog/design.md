# Design

## Context

- The lifecycle plugin (`plugins/lifecycle`) runs `openspec` and `backlog` by bare name through `nodeExec` (`execFile`): `openspec validate` in `src/gates.ts`, `openspec --version` and `openspec init` in `src/setup.ts`, `backlog init` and `backlog config set` in `src/backlog.ts`. It finds the backlog MCP server's program with `bash -lc "command -v backlog"` in `extensions/lifecycle.ts`. The plugin also runs in plain pi, through its default export.
- In pi-gui the lifecycle is a built-in (`apps/desktop/electron/extensions/lifecycle-builtin.ts`) and runs in the main process. Main runs the shared backlog MCP server itself, with the program from `apps/desktop/electron/mcp/resolve-backlog.ts` (also `bash -lc "command -v backlog"`). It never runs the program a session offers. The Backlog view runs `execFile("backlog", ...)` in `apps/desktop/electron/platform/backlog/backlog-owner.ts`.
- Main sets `process.env.PATH` once at startup (`augmentPosixPath`). Sessions run in the main process. pi's bash tool and composer `!` commands both build their environment with pi's `getShellEnv()`: `process.env` with pi's agent `bin` folder put first. The shell is `bash -c`, not a login shell, so it keeps that order.
- The repo uses `node-linker=hoisted`. electron-builder collects the app's production dependencies from that layout. `electron-builder.yml` already carries workarounds for nested versions the collector drops.

### Spikes (2026-12-11, scratch folders under `/tmp`)

1. **OpenSpec under the packaged Electron.** `ELECTRON_RUN_AS_NODE=1 <pi-gui.app>/Contents/MacOS/pi-gui <openspec>/bin/openspec.js` with `env -i PATH=/usr/bin:/bin` (no Node on `PATH`): `--version` printed 2.3.0; `init --tools none --no-animation .`, `new change`, `validate demo-change --strict` (exit 0), `status --change`, and `archive demo-change --yes` (exit 0, spec written to `openspec/specs/demo`) all worked.
2. **OpenSpec update check.** OpenSpec 2.3.0 checks npm for a newer version and can offer `npm install -g`. `OPENSPEC_NO_UPDATE_CHECK=1` turns the check off (`dist/core/version-check.js`).
3. **Backlog.md binary on its own.** `backlog.md-darwin-arm64/backlog` (a compiled Bun executable, 102 MB) with `env -i PATH=/usr/bin:/bin`: `--version` (1.57.4), `init Spike --defaults --integration-mode none`, `config set autoCommit true`, `config set remoteOperations false`, `task create`, `task list --json` and `config get statuses` worked. `mcp start` answered `initialize` with `serverInfo` `backlog.md` 1.57.4. The npm `cli.js` launcher is only a Node script that spawns this binary, so the binary can be run directly. The binary has no update check of its own.
4. **Signing.** The binary is ad-hoc signed by the linker. Re-signed with `--options runtime` and `resources/entitlements.mac.inherit.plist`, and also with no entitlements, it still ran. In the packaged spike app, electron-builder re-signed it with the hardened runtime and `codesign --verify --deep --strict` passed. Notarization with a Developer ID was not tested here; the release job does it.
5. **As an app dependency: broken.** With both packages added to `apps/desktop/package.json` and the Backlog.md platform package unpacked, `package:dir` reported OpenSpec's nested versions (`chalk@6.0.1`, `diff@9.0.0`, `cross-spawn@7.1.2`, `picomatch@4.0.7`, `zod@4.6.7`, `tinyglobby@0.2.17`) as "dependency not found on disk". The packaged `openspec init` then failed: `SyntaxError: Named export 'onExit' not found` from `signal-exit` (version 3 at the top instead of 4).
6. **As a workspace package with `pnpm deploy`: changes the app.** A workspace package `packages/bundled-tools` plus `pnpm deploy --legacy` (needs `--config.allow-unused-patches=true`) gave a working, self-contained tree. But the new member changed the root hoisting, and the desktop collector then also dropped `strip-ansi@6.0.1` and `zod@4.6.7`, which it kept before.
7. **As a separate install folder: works, app unchanged.** `apps/desktop/bundled-tools/` with `package.json` (exact pins), `.npmrc` (`node-linker=hoisted`) and `pnpm install --ignore-workspace` installed 68 packages in 1.4 s into a flat `node_modules` with its own `pnpm-lock.yaml`. Its only symlinks are in `.bin`. The root lockfile did not change. The lockfile lists all six Backlog.md platform packages; the install takes only the host's. Packaged with an `extraResources` entry (`bundled-tools/node_modules` -> `tools/node_modules`, without `.bin`): the collector output was identical to a baseline build, `assert-packaged-runtime-deps.mjs` reported the same 5 mismatches as the baseline (they exist on the base branch today), `Resources/tools/node_modules` held only `backlog.md-darwin-arm64`, `openspec init` from `Resources/tools` under the packaged Electron worked, and the app's signature verified.
8. **Launchers.** Two `sh` scripts in a folder whose path has a space (`/tmp/spike user data/bin`): `openspec` runs `ELECTRON_RUN_AS_NODE=1 OPENSPEC_NO_UPDATE_CHECK=1 exec '<pi-gui>' '<openspec.js>' "$@"`, `backlog` runs `exec '<backlog binary>' "$@"`. With that folder first on `PATH` and failing stand-ins second, `bash -c 'openspec --version; backlog --version; openspec list --json'` printed 2.3.0, 1.57.4 and the JSON.
9. **Size.** `Resources/tools` is 128 MB on disk and 50 MB as a zip (`zip -9`). The packaged spike app grew from 516 MB to 644 MB.
10. **Packaging hosts.** CI and release package each platform on a matching runner: macOS arm64 on `macos-latest`, Linux x64 on `ubuntu-latest`, Windows x64 on `windows-latest`. Each path runs `pnpm run build` before electron-builder.

## Goals / Non-Goals

**Goals:**

- The lifecycle, backlog setup, the backlog MCP server and the Backlog view work on a machine with no `openspec`, no `backlog` and no Node installed.
- Every pi-gui machine runs the same `openspec` and `backlog` as the bundled skills and gates.

**Non-Goals:**

- Bundling `gh`, `git`, `claude`, `pup`, or any sign-in.
- An MCP server for OpenSpec, or lifecycle tools that wrap `openspec`.
- Updating the tools automatically. A new version is a repo change.
- Changing plain pi. The lifecycle plugin keeps running bare `openspec` and `backlog` there.
- The first-run setup wizard (TASK-180).
- Keeping the bundled copies out of the integrated terminal (see Risks).

## Decisions

### D1. A separate install folder outside the workspace

`apps/desktop/bundled-tools/` holds:

- `package.json`: `{ "name": "pi-gui-bundled-tools", "private": true, "dependencies": { "@fission-ai/openspec": "2.3.0", "backlog.md": "1.57.4" } }`. These two exact versions are the pins.
- `.npmrc`: `node-linker=hoisted`.
- `pnpm-lock.yaml`, written by `pnpm install --ignore-workspace` in that folder.

`apps/desktop/package.json` gets `"build:bundled-tools": "pnpm --dir bundled-tools install --ignore-workspace --frozen-lockfile"`. `build:deps` runs it last, so `build`, `preview`, every `test:core:*` and `test:prod:*` script, and the CI and release packaging steps install the tools. `scripts/dev.mjs` runs it before it starts the watchers.

- _Why:_ spikes 5, 6 and 7. The folder is outside the workspace globs (`apps/*` matches only `apps/desktop`), so the app's own dependency tree and the root lockfile do not change.
- _Rejected:_ app dependencies (spike 5: OpenSpec breaks). A workspace package with `pnpm deploy` (spike 6: it changes what the desktop app ships). `openspec install`: it pipes an installer script from the `main` branch on GitHub into `sh`, so no lockfile pins it, and it needs the network at build time. OpenSpec on Electron as Node (spike 1) needs neither.

### D2. Packaging as an extra resource

`electron-builder.yml` `extraResources` gets:

```yaml
- from: bundled-tools/node_modules
  to: tools/node_modules
  filter:
    - "**/*"
    - "!.bin/**"
```

The files land in `<resources>/tools/node_modules`, on disk and outside `app.asar`, so no `asarUnpack` entry is needed. Each platform is packaged on its own runner (spike 10), so the host's Backlog.md binary is the right one.

### D3. One module resolves the tools

New `apps/desktop/electron/bundled-tools.ts`:

```ts
export interface BundledTools {
  readonly openspec: ToolCommand; // from plugins/lifecycle/src/exec.ts
  readonly backlog: ToolCommand;
}

export function resolveBundledTools(options: {
  readonly isPackaged: boolean;
  readonly resourcesPath: string;
  readonly appPath: string;
  readonly execPath: string;
  readonly platform: NodeJS.Platform;
  readonly arch: string;
}): BundledTools | undefined;

export function writeToolLaunchers(
  dir: string,
  tools: BundledTools,
  platform: NodeJS.Platform,
): void;
```

- The tools folder is `<resourcesPath>/tools/node_modules` when packaged, else `<appPath>/bundled-tools/node_modules`.
- `openspec` is `{ command: execPath, args: [<folder>/@fission-ai/openspec/bin/openspec.js], env: { ELECTRON_RUN_AS_NODE: "1", OPENSPEC_NO_UPDATE_CHECK: "1" } }` (spikes 1 and 2).
- `backlog` is `{ command: <folder>/backlog.md-<os>-<arch>/backlog, args: [], env: {} }`, where `<os>` is `windows` for `win32` and the platform name otherwise, and the file is `backlog.exe` on Windows (spike 3; the same rule as Backlog.md's own `resolveBinary.cjs`).
- `resolveBundledTools` returns `undefined` and main logs a warning when either file is missing. Then the app behaves as today. This only happens in a dev checkout that has not run `build:bundled-tools`; the packaged test proves a release has both files.

### D4. The app runs the tools directly

- `plugins/lifecycle/src/exec.ts`: the `Exec` options get `env?: Record<string, string>`, which `nodeExec` merges over `process.env`. New exported type `ToolCommand { command: string; args: string[]; env: Record<string, string> }` and `withTools(exec: Exec, tools: { openspec: ToolCommand; backlog: ToolCommand }): Exec`. `withTools` turns a call of `openspec` or `backlog` into `exec(tool.command, [...tool.args, ...args], { ...options, env: { ...tool.env, ...options.env } })` and passes every other call through.
- `LifecycleOptions` gets `tools?: { openspec: ToolCommand; backlog: ToolCommand }`. `createLifecycle` builds one `exec = options.tools ? withTools(base, options.tools) : base`, where `base` is `options.setupExec ?? nodeExec`. Inside `lifecycle()` every use of `nodeExec` and `setupExec` becomes that `exec`. `registerBacklog` uses `tools.backlog.command` (with `tools.backlog.args` before `mcp start`) when tools are given, and the `bash -lc` lookup only when they are not.
- `lifecycleFactories(root, tools?)` and `createLifecycleBuiltin(root, tools?)` pass the tools through. Plain pi passes none, so it keeps bare names.
- `BacklogOwnerOptions` gets `command?: ToolCommand`. `runBacklogCli` runs `execFile(command.command, [...command.args, ...args], { env: { ...process.env, ...command.env }, ... })`, with `{ command: "backlog", args: [], env: {} }` as the default. The `ENOENT` -> "cli-missing" mapping stays.
- `main.ts` passes `resolveBacklog: async () => bundledTools?.backlog.command ?? "backlog"` to `SharedMcpServers`. `apps/desktop/electron/mcp/resolve-backlog.ts` is deleted: with bundled tools the login-shell lookup has no use, and test mode sets `PATH` itself.

### D5. Threads find the tools through launchers first on PATH

Right after main has the single-instance lock, and before any window, session or MCP hub starts, main runs the steps below. A second launch that does not get the lock exits without writing anything, so it cannot point a running instance's launchers at another copy of the app (review round 1):

1. `bundledTools = resolveBundledTools(...)`, following the test-mode rule in D6.
2. When `bundledTools` is set: `writeToolLaunchers(<userData>/bin, bundledTools, process.platform)` and `process.env.PATH = <userData>/bin + delimiter + process.env.PATH`.

`writeToolLaunchers` writes, on every start, two `sh` scripts with mode `0o755`, each through a temporary file and a rename:

```sh
#!/bin/sh
ELECTRON_RUN_AS_NODE=1 OPENSPEC_NO_UPDATE_CHECK=1 exec '<execPath>' '<openspec.js>' "$@"
```

```sh
#!/bin/sh
exec '<backlog binary>' "$@"
```

Each path is single-quoted, with every `'` written as `'\''`. On Windows the paths use `/` instead of `\`, because pi runs Git Bash there. The scripts are rewritten on every start because the app's path can change: an app moved to another folder, or an AppImage, which mounts at a new path on each launch.

- _Why:_ spike 8. pi's shell keeps `process.env.PATH` order behind its own agent `bin` folder, so the launchers come before every folder of the app's `PATH`.
- _Rejected:_ launchers shipped inside the app with paths relative to themselves. The folder layout differs on each platform and in dev, so each would need its own script.

### D6. Test mode

When `PI_APP_TEST_MODE` is set, main resolves no bundled tools unless `PI_APP_TEST_BUNDLED_TOOLS=1`. Without it, the app behaves as today, so existing tests that put a stand-in `backlog` or `openspec` on `PATH` keep working. This follows `PI_APP_TEST_CLAUDE_BRIDGE=1`.

### D7. Precedence

The bundled copy wins, for the app and in threads, as the user decided. This differs from the Claude bridge, where a user's own copy wins. The bundled skills and gates are written for the pinned OpenSpec, so a different user copy could make a skill's commands or a gate's output differ from what the lifecycle expects.

## Risks / Trade-offs

- **Download size.** About 50 MB more per download and 128 MB more on disk, almost all the Backlog.md binary. -> Accepted: the user asked for bundling. A smaller Backlog.md build would be an upstream change.
- **Integrated terminal.** The terminal copies `process.env`, so `openspec` and `backlog` typed in pi-gui's terminal also run the bundled copies, unless the user's shell start files put another folder first. -> Left as is. Removing `<userData>/bin` from the terminal's `PATH` is a one-line follow-up if the user wants it.
- **Windows.** Launchers for Git Bash and `backlog.exe` follow the same rules, but nothing here runs on Windows. -> The Windows CI job still packages the app; a Windows check is a follow-up.
- **Notarization.** The Backlog.md binary is a new Mach-O file in the signed app. Spike 4 showed it runs with the hardened runtime after re-signing, but the Developer ID notarization only runs in the release job. -> The release job fails loudly if notarization rejects it.
- **Two lockfiles.** `apps/desktop/bundled-tools/pnpm-lock.yaml` is a second lockfile to keep up to date. -> It holds only these two tools.
