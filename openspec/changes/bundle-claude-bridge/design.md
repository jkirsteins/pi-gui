# Design

## Context

- `pi-claude-bridge` 0.13.2 (MIT, by Eli Dickinson) is a pi package whose extension is TypeScript source (`src/index.ts`), loaded by pi through jiti. It depends on `@anthropic-ai/claude-agent-sdk` 0.3.321 (Anthropic, proprietary, about 5 MB of JavaScript), `@modelcontextprotocol/sdk` and `cc-session-io`. The SDK pulls in a native `claude` binary per platform through optional dependencies (`@anthropic-ai/claude-agent-sdk-darwin-arm64` is 309 MB).
- The bridge picks its executable as `provider.pathToClaudeCodeExecutable` from `<agentDir>/claude-bridge.json`, else `bundledClaudeExecutable()` in `src/cc-child.ts`, which resolves the SDK's platform package. There is no environment variable.
- pi-gui loads extensions in two places: `SessionSupervisor` (threads) and `RuntimeSupervisor` (model list for the picker, Settings inventory, extension providers). Built-ins are inline factories (`BuiltinExtension`) gated by an app-wide preference. pi does not export the jiti loader it uses for path extensions.
- `apps/desktop/scripts/augment-path.cjs` already adds `~/.local/bin` and the Homebrew folders to `process.env.PATH` at startup, so a Dock-launched app finds `claude` there.

### Spikes (2026-12-06, scratch dir `/tmp/cb-spike`, pi 1.8.0 from this repo)

1. **Fresh profile by path.** `DefaultResourceLoader` with `additionalExtensionPaths: [<bridge>/src/index.ts]` and an agent dir whose settings list no packages loaded the bridge with no errors and registered 16 `claude-bridge` models.
2. **No native binary.** With the platform package deleted and no executable configured, a turn failed with "Native CLI binary for darwin-arm64 not found ... or set options.pathToClaudeCodeExecutable". With `pathToClaudeCodeExecutable` set to `~/.local/bin/claude` (Claude Code 2.1.337), a Haiku turn replied `PONG`.
3. **Inside an asar under Electron.** The bridge and its dependencies packed into an asar (platform package removed), loaded by path under this repo's Electron with `ELECTRON_RUN_AS_NODE=1`: 16 models, real turn replied `PONG`.
4. **Two copies.** With the user's `npm:pi-claude-bridge@0.13.2` in settings plus the bundled path, pi loaded both without error (double registration). Inside `extensionsOverride`, both report `origin: "top-level"`, so `sourceInfo` cannot tell them apart there. Reading the `package.json` two folders up from `resolvedPath` (name `pi-claude-bridge`) identifies both; filtering out the bundled one left only the user's copy and the 16 models.
5. **Environment override.** A one-line change at the top of `bundledClaudeExecutable()` returning `process.env.PI_GUI_CLAUDE_EXECUTABLE` made the bridge launch a stand-in script with `--model=claude-haiku-5-5[1m]`. With the user's `claude-bridge.json` also setting a path, the configured path won (the real `claude` replied `PONG`, the stand-in never ran).
6. **Auth check.** `claude auth status` prints JSON with `"loggedIn": true` (exit 0) when logged in and `"loggedIn": false` (exit 1) for an empty `CLAUDE_CONFIG_DIR`.
7. **Size.** Of the dependencies the bridge adds, pi-gui already ships pi and its provider SDKs. New: the Agent SDK JavaScript (~5 MB), `@modelcontextprotocol/sdk` (~6 MB), `cc-session-io` and small transitive packages.

## Goals / Non-Goals

**Goals:**

- `claude-bridge` models work on a fresh pi-gui profile with Claude Code installed and logged in.
- No pi fork and no copy of pi's extension loader.

**Non-Goals:**

- Shipping the native `claude` binary.
- The terminal `pi` CLI getting the bundled bridge.
- Updating the bridge automatically. A new version is a repo change (pin + patch).
- Running `claude auth login` from the app. The notice tells the user the command.
- Falling back to an API key when the plan's limits are spent. Overflow is the Claude account's own extra usage setting, which Claude Code (and so the bridge) honours. Considered and rejected on 2026-12-06: `pi-claude-pro` (no Claude Code, but it sends requests as Claude Code and its README warns it can break Anthropic's Consumer Terms) and pi's own `anthropic` subscription sign-in (billed as extra usage per token, per pi's 0.66.0 changelog).
- Telling apart a user's own bridge that brings its own binary from one that needs `claude` on `PATH` in the check. The check looks at the machine's `claude` whenever the bundled bridge is switched on.

## Decisions

### D1. Load the bridge by path, gated by an extensions override

`packages/pi-sdk-driver` gets an exact dependency on `pi-claude-bridge` and a module `bundled-claude-bridge.ts` that resolves `<package>/src/index.ts` (like `resolveBundledPiCliPath`). Both supervisors add that path to `additionalExtensionPaths` and pass an `extensionsOverride` that removes the bundled entry when:

- the "Claude bridge" built-in is switched off, or
- any other loaded extension's package (the `package.json` two folders above its `resolvedPath`) is named `pi-claude-bridge`.

- _Why:_ spike 1 and 3. pi compiles and aliases the TypeScript the same way it does for a user's install, including inside the asar.
- _Rejected:_ importing the bridge into the main bundle. `BRIDGE_VERSION` reads `../package.json` relative to `import.meta.url`, which breaks once bundled. _Rejected:_ an inline factory that loads the module itself. It would copy pi's jiti setup (aliases, virtual modules).

### D2. Built-in identity and switch

`BuiltinExtension` gains an optional `extensionPath` form, or the supervisors take a separate `bundledExtensions` list with `{ name, displayName, description, extensionPath }`. Either way, the name `pi-gui-claude-bridge` uses the existing built-in preference store, Settings shows it as a built-in ("Claude bridge"), and the runtime inventory records it with `source: "builtin"` so its toggle goes through the built-in preference and never writes `settings.json` (spike: toggling a `temporary`-scope extension throws "Cannot update extension at scope temporary"). The implementer picks the form that adds the least code. Behaviour is fixed by the spec.

### D3. Executable through a pnpm patch and an environment variable

`patches/pi-claude-bridge@<version>.patch` (pnpm `patchedDependencies`) adds, as the first line of `bundledClaudeExecutable()`: return `process.env.PI_GUI_CLAUDE_EXECUTABLE` when set. At startup, the main process finds the first executable `claude` on the augmented `PATH` and sets that variable. Precedence stays: the user's `claude-bridge.json` path, then pi-gui's, then the SDK's binary (spike 5).

- _Rejected:_ writing `pathToClaudeCodeExecutable` into the user's `claude-bridge.json`. It edits a file shared with the terminal pi and with a user's own copy. _Rejected:_ a stand-in `@anthropic-ai/claude-agent-sdk-<platform>` package with a launcher script. It squats on Anthropic's package name.
- TASK-160 proposes the variable upstream, so the patch can go.

### D4. Packaging

`electron-builder.yml` `files` excludes `**/node_modules/@anthropic-ai/claude-agent-sdk-*/**` (the platform packages; the SDK itself stays). The bridge stays inside the asar (spike 3). The production spec `apps/desktop/tests/production/packaged-claude-bridge.spec.ts` (script `test:prod:packaged-claude-bridge`, same shape as `test:prod:packaged-lifecycle`) checks the packaged version against the pin, the absence of platform packages, and the model list on an empty agent dir. It needs no Claude login.

### D5. Claude Code check

A main-process owner runs `<claude> auth status` with a timeout when the bundled bridge is switched on: at startup, when the switch is turned on, and on "Check again". State: `ok`, `missing` (no `claude` on `PATH`), `logged-out` (`loggedIn: false`), or `failed` (any other exit or unreadable output, with stderr). The state reaches the renderer over IPC alongside the MCP status. The sidebar shows `claude-code-attention-badge` next to the MCP badge while the state is not `ok`; it opens Settings > Providers, which shows `claude-code-notice` with the matching text (install Claude Code from https://claude.com/claude-code, or run `claude auth login`) and a "Check again" button.

### D6. Tests and test mode

When `PI_APP_TEST_MODE` is set, the bundled bridge is not loaded and the check does not run, unless the test sets `PI_APP_TEST_CLAUDE_BRIDGE=1`. Existing core tests keep their model lists and never see a badge. Core tests for the check put a stand-in `claude` on an exact `PATH` (`PI_APP_TEST_EXACT_PATH=1`). Driver tests use stand-in `claude` scripts that log their arguments, so no test calls a real model.

## Risks / Trade-offs

- [The patch breaks on a bridge upgrade] -> The pin is exact. `pnpm install` fails loudly when a patch no longer applies. The driver test for the stand-in launch fails if the variable is ignored.
- [Users' Claude Code version differs from the one the bridge was built against (2.1.321)] -> The bridge already supports older Claude Code set through `pathToClaudeCodeExecutable` (it keeps a compatibility path for it). Spike 2 ran 2.1.337.
- [Redistributing Anthropic's SDK JavaScript] -> The user chose this. Only the JavaScript is shipped, not the binary.
- [False "missing" badge for a user whose own bridge copy brings its own binary] -> They can switch the bundled bridge off. Listed as a non-goal.
- [Every fresh user without Claude Code sees the badge] -> Intended for this opinionated build. The switch turns it off.
