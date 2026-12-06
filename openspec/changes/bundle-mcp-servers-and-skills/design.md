# Design

## Context

- pi-gui hands pi's own add-ons (`mcp`, `codemode`, `tool-search`) to every session as inline built-in extensions (`packages/pi-sdk-driver/src/pi-addon-extensions.ts`, used by `session-supervisor.ts` and `runtime-supervisor.ts`).
- pi's `mcp` extension connects the servers in `mcp.json` and any server an extension registers with `pi.registerMcpServer()`. When both define the same name, the `mcp.json` entry wins. The lifecycle plugin already registers `backlog` this way.
- Settings > MCP servers and the sidebar badge get their rows from `McpStatusOwner` (`apps/desktop/electron/mcp/mcp-status-owner.ts`), which runs the bundled pi CLI: `pi mcp list --json`, `pi mcp login`, `pi mcp logout`. The CLI reads only `mcp.json` and does not load extensions, so it cannot see registered servers.
- pi keeps OAuth state in `<agent-dir>/mcp-auth.json`, keyed by `mcp__<name>|<url>`. The key does not depend on where the server was defined, so a bundled `vercel` and an `mcp.json` `vercel` at the same URL share one sign-in.
- pi-mcp builds the authorization request's `scope` from, in order: the server's `oauth.scope`, the resource's `scopes_supported`, the client metadata. Vercel's resource lists only `openid`, so pi asked for `openid`, and Vercel issued a 1-hour access token with no refresh token.
- Packaged builds run Electron 37 (Node 22.21). `chrome-devtools-mcp` 1.15.0 needs Node `^20.19 || ^22.12 || >=23`.

### Spikes (run on this machine, 2026-12-06)

1. **Vercel refresh.** In a throwaway agent directory, pi's `signInMcpServer` with `oauth.scope: "openid offline_access"` built an authorization URL with that scope plus `prompt=consent`. After approval, the stored tokens had `scope=openid offline_access` and a refresh token. The access token was then replaced with garbage and its expiry set in the past. A new `McpServerConnection` connected (300 tools), and the stored access token had been replaced by pi's refresh. Result: the scope alone fixes the 1-hour sign-in. Nothing else is needed.
2. **In-process status.** Run under Electron as Node (`ELECTRON_RUN_AS_NODE=1`), `McpServerConnection` + `createDefaultTransport` + `McpOAuthCredentialStore` imported from pi's `dist/extensions/mcp/runtime.js` reported `vercel` connected (300 tools) with the real credentials, and `chrome-devtools` connected (33 tools).
3. **Chrome DevTools under Electron's Node.** `chrome-devtools-mcp@1.15.0` installed from npm and started as `<Electron> <pkg>/out/Default/gen/src/bin/chrome-devtools-mcp.js --headless --isolated --no-usage-statistics` with `ELECTRON_RUN_AS_NODE=1` connected over stdio and listed 33 tools. An earlier spike (from the Chrome DevTools thread) opened a page headless through `new_page`.
4. **Other servers' sign-in.** Cloudflare's stored grant already includes `offline_access` and a refresh token. OpenRouter's sign-in server issues no refresh token, and its access token lasts 7 days. Only Vercel needs a configured scope.
5. **Skills.** pi's `loadSkills` keeps the first skill of a name and reports later ones as a collision. `DefaultResourceLoader` loads the settings' skill paths before `additionalSkillPaths`, so a user's skill wins over one passed as an additional path.
6. **pup carries the skills.** `pup skills install --dir /tmp/pup-spike/skills --type skill` (pup 0.38.0) wrote the seven `dd-*` folders in 64 ms with no network, byte-identical to the copies in `~/.pi/agent/skills`. So the skills match whatever pup version is installed.
7. **License.** `chrome-devtools-mcp` is Apache-2.0. The Datadog skills are not redistributed (pup writes them on the user's machine).

## Goals / Non-Goals

**Goals:**

- Bundled servers and skills work on a fresh install with an empty agent directory.
- Bundled servers behave in Settings the way `mcp.json` servers do, and they share pi's credential store.

**Non-Goals:**

- The terminal `pi` CLI does not get the bundled servers or skills.
- No per-skill switch for bundled skills. A user turns one off by adding their own skill of that name.
- No change to how `mcp.json` servers are read, signed in or shown.
- `pup` is not shipped, and no copy of the skills is kept in the repository.
- No warning about pup's own sign-in (`pup auth status`). Only a missing or failing pup is reported.
- No automatic cleanup of entries a user already has in `~/.pi/agent/mcp.json` or `~/.pi/agent/skills` with the same names. Those simply win.

## Decisions

### D1. Register bundled servers from a pi-gui built-in extension

A new inline built-in extension, `bundled-mcp`, is added next to pi's add-ons in both supervisors. At session start it calls `pi.registerMcpServer(name, config)` for each bundled server that is switched on. It gets the list and the switch state from the app through the supervisor options.

- _Why:_ `registerMcpServer` is pi's supported way to add servers without touching user files, and pi already gives `mcp.json` precedence on a name clash (required by the spec).
- _Rejected:_ writing the servers into the global `mcp.json` at startup. It edits a user-owned file and fights later user edits. The user chose in-memory registration.

### D2. The list lives in the desktop app; tests replace it

`apps/desktop/electron/mcp/bundled-mcp-servers.ts` exports the list. Each entry is a pi `McpServerConfig` (`url` + `oauth.scope`, or `command` + `args` + `env`) with `exposure: "deferred"` and a `description`. The `chrome-devtools` entry is built at runtime:

- command: `process.execPath`
- env: `ELECTRON_RUN_AS_NODE=1`
- args: the resolved `chrome-devtools-mcp` bin file, then `--headless --isolated --no-usage-statistics --no-performance-crux`

Packaged builds resolve the bin file from `app.asar.unpacked`.

When `PI_APP_TEST_MODE` is set, the list is empty unless the test sets `PI_APP_TEST_BUNDLED_MCP_SERVERS` to a JSON object of name -> config. The value `true` for a name takes the real entry, so tests can use the real `chrome-devtools`. This keeps every existing core test off the real Vercel, Cloudflare and OpenRouter servers and away from Chrome. The production code path is the same apart from where the list comes from.

### D3. Status, sign-in and sign-out of bundled servers run in-process with pi's own classes

A new `packages/pi-sdk-driver/src/bundled-mcp.ts` exposes `readBundledMcpStatus`, `signInBundledMcpServer` and `signOutBundledMcpServer`. They are built on pi's `McpServerConnection`, `createDefaultTransport`, `McpOAuthCredentialStore` and `signInMcpServer`, loaded from pi's `dist/extensions/mcp/runtime.js`. The module is found next to pi's package entry, the same way `resolveBundledPiCliPath` finds `bundle/cli.js`, because pi's `exports` map does not list it.

Sign-in opens the authorization URL with the platform launcher found on PATH (`open` / `xdg-open` / `start`), as pi's CLI does, so the existing stub browser in tests works unchanged. `McpStatusOwner` gains a second source:

- It merges the bundled rows into the `pi mcp list` rows.
- It drops any bundled row whose name an `mcp.json` row already has.
- It routes Sign in, Cancel and Sign out by origin.

Each row gets an origin field (`"config" | "bundled"`) and, for bundled rows, `enabled`. A bundled row that is switched off has state `disabled` and is not connected.

- _Why:_ the CLI cannot see registered servers. These are pi's own classes, so connection, refresh, locking and credential format match what threads do. That keeps `pi-sdk-driver` thin; nothing in pi is reimplemented.
- _Rejected:_ a temporary `mcp.json` for the CLI. The CLI reads `mcp.json` and `mcp-auth.json` from the same agent directory, so credentials would land in the wrong place.
- _Rejected:_ asking a live session's `mcp` extension. There may be no session for the folder, and the state would lag.

### D4. The switch is pi-gui state, and threads reload when it changes

The switch state is a map of server name -> boolean in pi-gui's user data (`ui-state.json` via the app store), defaulting to on. Changing a switch goes through the same path the app uses after an `mcp.json` change: mark MCP status stale, re-read it, and reload open threads (mid-turn threads reload when the turn ends). On reload the extension registers only the servers that are on.

### D5. Chrome DevTools is an app dependency, unpacked from the asar

`chrome-devtools-mcp` is pinned exactly (`1.15.0`) in `apps/desktop/package.json` dependencies. Its folder is added to `asarUnpack` in `electron-builder.yml` because a child process runs it from disk. The default flags follow the user's choice (headless, throwaway profile). `--no-performance-crux` keeps trace URLs from being sent to Google's CrUX API.

### D6. Datadog skills come from the local pup at each start

At startup, the main process:

1. Finds `pup` on the PATH it already builds for threads. That PATH includes the login shell's directories, so Homebrew's `pup` is found when the app is launched from the Dock.
2. Empties `<userData>/pup-skills`.
3. Runs `pup skills install --dir <userData>/pup-skills --type skill --yes`, with a timeout.

The result is kept as a pup state: `ok`, `missing`, or `failed` with stderr. When the state is not `ok`, the folder stays empty, so skills from an earlier start are not loaded (spec).

Both supervisors pass `<userData>/pup-skills` as `additionalSkillPaths` to `DefaultResourceLoader`. The startup step finishes before the first session is created. A user's skill of the same name wins by pi's own rule (spike 5).

The pup state goes to the renderer over IPC, alongside the MCP status. The sidebar shows a second badge next to the MCP badge (`pup-attention-badge`) while the state is not `ok`, and clicking it opens Settings > Skills. Settings > Skills shows the notice (`pup-skills-notice`) with the brew commands and, when `failed`, pup's error text.

Tests put a stand-in `pup` script on PATH, or leave it off, using the same PATH technique as the stub browser. When `PI_APP_TEST_MODE` is set, the pup step is skipped (state `ok`, empty folder) unless the test sets `PI_APP_TEST_PUP=1`. Otherwise existing tests would behave differently on machines with and without a real pup.

- _Why:_ the user wants pup to be the source, so skills track the installed pup version, and the warning works like the MCP one.
- _Rejected:_ vendored copies in the repo. They go stale and duplicate what pup already ships.
- _Rejected:_ installing into `~/.pi/agent/skills`. It writes user files, and pi-gui would then own files it cannot tell apart from the user's.

## Risks / Trade-offs

- [Deep import of pi's `runtime.js` can break on a pi upgrade] -> The core tests exercise status, sign-in, sign-out and refresh against it, so an upgrade that moves the file fails CI. The import sits in one module.
- [Vercel could stop accepting `offline_access`] -> Sign-in would then fail with Vercel's error shown on the row. Removing the scope is a one-line change.
- [OpenRouter still needs a new sign-in every 7 days] -> That is OpenRouter's choice (no refresh token issued). It shows as needs sign-in with the usual button.
- [Chrome missing on a machine] -> `chrome-devtools` connects (the server starts without Chrome) but its tools fail when called. The error text comes from the server. Users can switch it off.
- [App size grows by about 12 MB] -> Accepted for the feature.
- [A status read starts the Chrome DevTools server process each time] -> It starts in well under a second and does not launch Chrome until a tool runs. It runs under the existing stale-read throttle.
- [Existing personal `mcp.json` entries named `vercel` etc. shadow the bundled ones, so this machine keeps the old Vercel scope] -> Expected (spec). After merge, the lead offers to remove those three entries and the duplicate `dd-*` skills from `~/.pi/agent`.
- [The pup badge shows for every user without pup, including people who never use Datadog] -> Accepted for this opinionated build. The user can install pup to clear it.
- [pup is updated while the app runs] -> The new skills load at the next start. Threads keep the files already in the folder until then.

## Migration Plan

No data migration. Existing `mcp-auth.json` entries keep working because the key is name + URL. Rollback is reverting the PR. Credentials stored by a bundled sign-in stay valid for an `mcp.json` server of the same name and URL.
