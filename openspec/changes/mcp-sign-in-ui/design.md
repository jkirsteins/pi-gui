# Design

## Context

See proposal.md - Why. Facts this design rests on, each checked on pi 1.8.0 (2026-12-06):

- pi stores MCP OAuth credentials in `<agentDir>/mcp-auth.json`, keyed by server name and URL. Every session's MCP extension and the `pi mcp` CLI read the same file.
- A running session checks, on each `turn_start`, whether credentials of servers waiting for sign-in changed, and reconnects those servers (`dist/extensions/mcp/index.js`, the `turn_start` handler and `reconnectSignedIn`). pi documents this as "A running session uses the new credentials on its next turn." pi rebuilds the tool list for every model request (`agent-session.js` `prepareRequest` reads `agent.state.tools`), and deferred tools are loaded through `tool_search` at call time.
- The MCP extension's connection state and `listeners` are private to each session. The package exports only `createMcpExtension` for MCP; `runMcpCommand`, `signInMcpServer` and `McpOAuthCredentialStore` are not in the package `exports`.
- `pi mcp list --json` connects to each enabled server and prints `{ servers: [{ name, scope, source, enabled, exposure, transport, state, tools, error? }], errors }`. `state` is `connected`, `needs-auth`, `failed` or `disabled`. It exits 1 when any enabled server is not connected; the JSON is still printed.
- `pi mcp login <name> [--timeout <s>]` prints `Sign in to MCP server "<name>" in your browser:` and the URL on stdout, opens the URL with the platform launcher (`open`, `xdg-open` or `rundll32`) looked up on PATH, waits for the loopback callback (with no TTY it never prompts for a pasted URL), writes `mcp-auth.json`, and exits 0. On timeout or failure it prints the reason on stderr and exits 1. Default timeout 300 s.
- `pi mcp logout <name>` deletes the server's stored credentials.
- Spike: `ELECTRON_RUN_AS_NODE=1 <pi-gui.app>/Contents/MacOS/pi-gui <app.asar>/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js mcp list --json` ran from the packaged app and printed the three servers as `needs-auth`. The same with `mcp login vercel --timeout 6`, a throwaway `PI_CODING_AGENT_DIR` and a stub `open` on PATH printed the real Vercel authorization URL, called the stub `open` with it, and exited 1 after 6 s with the timeout message.
- Spike, open thread after sign-in (`/tmp/mcp-turn-spike`: a local OAuth MCP server with dynamic registration and PKCE, a scripted OpenAI-compatible model, `pi --mode rpc`, and `pi mcp login` with a stub `open` that follows the redirect). The same RPC session sent one message before the sign-in and two after. Results:
  - `deferred`: the first message after the sign-in ran `tool_search`, which loaded `mcp__srv__echo`, and the next model request called it. The server recorded the call.
  - `direct`: the first model request after the sign-in did not yet list `mcp__srv__echo`, because pi reconnects during `turn_start`, after that request's tool list is fixed. The next model request listed it and called it.
  - The sign-in itself, against the fake server, registered a client, passed the PKCE check, stored tokens and printed `Signed in to MCP server "srv" (1 tools).`
- pi-gui already passes `openUrl` to `createMcpExtension` for in-thread sign-in (`apps/desktop/electron/main.ts` `openMcpSignInUrl`). Settings > MCP servers (`settings-mcp-section.tsx`) lists `mcp.json` entries but no connection state.

## Goals / Non-Goals

**Goals:**

- Live state, sign-in and sign-out for MCP servers in the app, built only on pi's public `pi mcp` CLI.
- A sidebar badge for servers that need attention.

**Non-Goals:**

- Changing pi's in-thread "MCP servers need attention ... Run /mcp to fix." message. It comes from pi; the badge is the app's answer to it.
- Exposure, per-tool settings, or reconnecting servers inside a running thread. pi reconnects on the next turn.
- Provider-token servers (`auth.provider`). They sign in through the existing provider login, not OAuth.
- Pasting a redirect URL when the browser runs on another machine.

## Decisions

### Run pi's `mcp` CLI as a child process

The main process runs the bundled pi CLI with Electron's own binary: `process.execPath` with `ELECTRON_RUN_AS_NODE=1` and the path to `@earendil-works/pi-coding-agent/dist/bundle/cli.js`, `cwd` set to the workspace path, and `PI_CODING_AGENT_DIR` passed through. `pi-sdk-driver` owns the path lookup (it already depends on pi) and exposes a small function that runs `mcp <args>` and returns stdout, stderr and the exit code. It resolves the package entry and joins `bundle/cli.js` beside it, since the `exports` map does not list that file.

Alternatives considered:

- Import pi's internal MCP modules by file path. This bypasses pi's public `exports`, breaks on any internal move, and couples pi-gui to private APIs.
- Read state from a running session's MCP extension. Its state is private, it needs an open thread, and there may be none.
- Patch pi to export the CLI functions. This forks pi, which the repo rules forbid unless necessary, and it is not necessary.
- Spawn a separately installed `pi`. Not every user has one, and its version can differ from the bundled runtime.

### State is per selected folder

`pi mcp list --json` runs with `cwd` = the selected workspace, so it covers the global `mcp.json` plus that folder's project `mcp.json`, just like the threads in that folder. Settings already works per workspace. The badge shows the selected folder's count. The main process keeps the last result per workspace and refreshes it:

- at startup and when the selected folder changes;
- when a window gains focus, at most once per 30 s (each read connects to every server);
- after sign-in, sign-out, "Check again", and add, remove or enable changes in Settings.

Only one read per workspace runs at a time. A request that arrives while one runs is answered by that run. The renderer receives state through a push event plus an initial fetch, like other app state.

### Sign-in runs `pi mcp login` and is cancellable

Sign in spawns `mcp login <name>` (with `-l` when the server's scope is `project`). The main process reads stdout until it finds the authorization URL and pushes `{ server, phase: "waiting", url }` to the renderer. The row shows "Waiting for sign-in in your browser", the link with a copy button, and Cancel. pi's CLI opens the browser itself, through the platform launcher. Cancel kills the child process. When the child exits, the main process re-reads state and pushes the new state, plus stderr's last line as the row's error when the exit code is not 0 and the user did not cancel. Only one sign-in per server runs at a time. Quitting the app kills running sign-ins.

The browser opening is left to pi's CLI, so pi-gui does not also open the URL; one launch, not two. The URL comes from the server's OAuth metadata exactly as in the terminal flow.

### Sign-out runs `pi mcp logout`

Sign out is shown on connected servers that can use OAuth. pi's rule is an HTTP server with neither an `Authorization` header nor `auth`. The main process, which sees the full config, computes this and sends only the boolean to the renderer; header values never leave main. It runs `mcp logout <name>` (with `-l` for project scope), then re-reads state.

### Badge

A button at the bottom of the sidebar, next to Settings: "N MCP servers need attention" (singular for 1), counting `needs-auth` and `failed` among enabled servers. Clicking it opens Settings on the MCP servers section. It is hidden while the count is 0 or no state has been read yet.

### Test setup

Core Electron tests need no network:

- `apps/desktop/tests/helpers/oauth-mcp-server.ts`: a local HTTP MCP server on `127.0.0.1` that answers 401 with a `WWW-Authenticate` resource-metadata challenge until it gets a valid bearer token. It serves protected resource metadata (RFC 9728), authorization server metadata (RFC 8414) with a `registration_endpoint` and no CIMD support (so pi registers dynamically), dynamic registration, an authorize endpoint that redirects to the loopback callback with a code (or with `error=access_denied` when set to deny), and a PKCE-checking token endpoint. It exposes one tool and records calls to it.
- A stub browser: a directory first on PATH (via `envOverrides`) with executable `open` and `xdg-open` scripts. In "approve" mode they fetch the URL and follow the redirect to the callback. In "never" mode they only record the URL. Tests set `PI_APP_TEST_EXACT_PATH=1` so the app does not prepend other PATH entries in front of the stub.
- Scripted model responses come from the existing `scripted-openai-server.ts` helper. The open-thread test uses `deferred` exposure, as the real servers do: the scripted model calls `tool_search`, then the found tool.
- `apps/desktop/package.json` gets `test:core:mcp-sign-in` (core lane env, `tests/core/mcp-sign-in.spec.ts`) and `test:prod:packaged-mcp-status` (`package:dir`, then `tests/production/packaged-mcp-status.spec.ts`). The packaged test sets PATH to `/usr/bin:/bin:/usr/sbin:/sbin` and `PI_APP_TEST_EXACT_PATH=1`, so the app does not add `/opt/homebrew/bin` or other directories where a `pi` may be installed.

## Risks / Trade-offs

- [Each state read opens a connection to every server; slow servers delay the badge] -> Reads run in the background with the 30 s focus throttle. pi's own connect timeouts bound them.
- [pi changes the `mcp list --json` shape or the login stdout line] -> The parser fails closed: an unparseable result shows "Could not read MCP server state" with the stderr text, and no badge. Tests run against the bundled pi, so a bump that changes it fails CI.
- [With `direct` exposure an open thread's first model request after a sign-in does not see the server's tools yet; the next request does (spike above)] -> Accepted. This is pi's timing, the user's servers use `deferred`, and the spec's guarantee is stated for `deferred`. The open-thread test uses `deferred`.
- [On Windows the CLI opens the browser through `rundll32`] -> No change needed. Not covered by the core lane, which runs on macOS and Linux.
- [A sign-in left waiting holds a loopback port and a child process for up to 300 s] -> Cancel, app quit, and pi's own timeout end it.
