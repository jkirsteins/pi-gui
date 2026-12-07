# bundled-mcp-servers Specification

## Purpose

Makes pi-gui an opinionated build that comes with a fixed set of MCP servers, so every user gets Vercel, Cloudflare, OpenRouter and Chrome DevTools in every thread without writing an `mcp.json`, and can sign in to them, keep them signed in, and switch them off from Settings.

## Requirements

### Requirement: The app ships four MCP servers

The system SHALL ship these MCP servers, each with `deferred` exposure: `vercel` at `https://mcp.vercel.com` with OAuth scope `openid offline_access`, `cloudflare` at `https://mcp.cloudflare.com/mcp`, `openrouter` at `https://mcp.openrouter.ai/mcp`, and `chrome-devtools`, a local server shipped inside the app that runs Chrome headless with a throwaway profile and without sending usage statistics.

#### Scenario: The bundled list names the four servers

- **WHEN** the app's bundled MCP server list is read
- **THEN** it holds exactly `vercel`, `cloudflare`, `openrouter` and `chrome-devtools`; the first three have the URLs above, every server has `deferred` exposure, `vercel` asks for the OAuth scope `openid offline_access`, and `chrome-devtools` starts the server file shipped with the app with `--headless`, `--isolated` and `--no-usage-statistics`
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/bundled-mcp-servers.spec.ts -g "the bundled list names the four servers"`

### Requirement: Threads reach bundled servers without an mcp.json

Every thread SHALL be able to find and call the tools of each bundled server that is switched on, through `tool_search`, when the agent directory has no `mcp.json`.

#### Scenario: A thread calls a bundled server's tool

- **WHEN** the agent directory has no `mcp.json`, a bundled server that needs no sign-in is switched on, and a message is sent whose model searches for that server's tool with `tool_search` and then calls it
- **THEN** the tool call reaches the server and the thread shows its result
- **Verified by:** `pnpm --dir apps/desktop run test:core:bundled-mcp -g "a thread calls a bundled server tool without an mcp.json"`

### Requirement: A user's mcp.json entry replaces a bundled server

When the global or project `mcp.json` defines a server with the same name as a bundled server, the system SHALL use the `mcp.json` entry in threads and in Settings, and SHALL NOT connect to the bundled one.

#### Scenario: Same name in mcp.json wins

- **WHEN** a bundled server `vercel` points at one URL, the global `mcp.json` defines `vercel` at another URL, and a thread calls `vercel`'s tool after finding it with `tool_search`
- **THEN** Settings shows one `vercel` row, not marked as bundled; the call reaches the `mcp.json` server; and the bundled URL receives no MCP request
- **Verified by:** `pnpm --dir apps/desktop run test:core:bundled-mcp -g "an mcp.json server with a bundled server's name replaces it"`

### Requirement: Settings and the sidebar show bundled servers

Settings > MCP servers SHALL list each bundled server that is not replaced by an `mcp.json` entry, mark it as bundled, and show its live state the way it does for `mcp.json` servers: connected with its tool count, needs sign-in, or failed with the error. The sidebar badge SHALL count bundled servers that are switched on and need sign-in or failed.

#### Scenario: A bundled server that needs sign-in

- **WHEN** the app starts with no `mcp.json` and one bundled OAuth server with no stored sign-in
- **THEN** Settings shows that server's row marked as bundled, saying it needs sign-in and offering Sign in, and the sidebar badge says 1 MCP server needs attention
- **Verified by:** `pnpm --dir apps/desktop run test:core:bundled-mcp -g "a bundled server that needs sign-in shows in settings and the badge"`

### Requirement: Signing in to and out of a bundled server

Sign in and Sign out SHALL work on bundled OAuth servers from their Settings row as they do for `mcp.json` servers. A sign-in SHALL store the credentials in `mcp-auth.json` in pi's agent directory under the server's name and URL, and threads SHALL use it without a restart. A sign-out SHALL remove them.

#### Scenario: Sign in to a bundled server

- **WHEN** Sign in is clicked on a bundled server that needs sign-in and the browser approves access
- **THEN** the row shows the server as connected with its tool count, the badge no longer counts it, and `mcp-auth.json` in the agent directory holds credentials for that server
- **Verified by:** `pnpm --dir apps/desktop run test:core:bundled-mcp -g "signing in to a bundled server connects it and stores the credentials"`

#### Scenario: Sign out of a bundled server

- **WHEN** Sign out is clicked on a bundled server that is signed in
- **THEN** the row shows the server as needing sign-in and `mcp-auth.json` no longer holds credentials for that server
- **Verified by:** `pnpm --dir apps/desktop run test:core:bundled-mcp -g "signing out of a bundled server removes its credentials"`

### Requirement: A bundled server's sign-in renews itself

For a bundled OAuth server configured with `offline_access`, the system SHALL ask for that scope at sign-in, and when the access token has expired SHALL renew it with the refresh token, so the server stays connected without a new browser sign-in.

#### Scenario: An expired access token is renewed

- **WHEN** a bundled OAuth server configured with scope `offline_access` is signed in from Settings against an authorization server that issues a refresh token only when `offline_access` is asked for, its access token then expires, and a thread calls its tool
- **THEN** the call reaches the server, the authorization server received a refresh-token request, the browser was opened only for the first sign-in, and Settings still shows the server as connected
- **Verified by:** `pnpm --dir apps/desktop run test:core:bundled-mcp -g "a bundled server renews an expired access token without a new sign-in"`

### Requirement: Each bundled server can be switched off

Each bundled server's Settings row SHALL have an on/off switch that is on by default. A server that is switched off SHALL NOT be connected, SHALL NOT be counted by the badge, and SHALL NOT be reachable from any thread, including threads that were open when it was switched off. pi-gui SHALL remember the switch across restarts.

#### Scenario: Switching a bundled server off

- **WHEN** a thread is open, a bundled server that needs sign-in is switched off in Settings, and a new message is sent in that thread whose model searches for the server's tool with `tool_search`
- **THEN** the row shows the server as off, the badge is hidden, the search finds no tool of that server, and the server receives no MCP request after the switch
- **Verified by:** `pnpm --dir apps/desktop run test:core:bundled-mcp -g "switching a bundled server off hides it from threads and the badge"`

#### Scenario: The switch is remembered

- **WHEN** a bundled server is switched off and the app is quit and started again
- **THEN** the row still shows the server as off and the server receives no MCP request
- **Verified by:** `pnpm --dir apps/desktop run test:core:bundled-mcp -g "a switched off bundled server stays off after a restart"`

### Requirement: Chrome DevTools works with no separate install

The `chrome-devtools` server SHALL run from the app itself, needing only an installed Chrome: no Node, npm or npx on the PATH. A thread SHALL be able to open a web page with it and read the page.

#### Scenario: A thread reads a page through Chrome DevTools

- **WHEN** the bundled `chrome-devtools` server is switched on, a local web page titled with a known text is served, and a message is sent whose model finds `new_page` with `tool_search`, opens the page's URL with it, and then calls `take_snapshot`
- **THEN** Settings shows `chrome-devtools` as connected with its tool count, and the thread shows a snapshot result that contains the page's known text
- **Verified by:** `pnpm --dir apps/desktop run test:core:bundled-mcp -g "a thread reads a local page through the bundled chrome devtools server"`

#### Scenario: The packaged app runs Chrome DevTools without Node on the PATH

- **WHEN** the packaged app starts with a PATH of only system directories, which hold no `node`, `npm` or `npx`
- **THEN** Settings shows the bundled `chrome-devtools` server as connected with its tool count
- **Verified by:** `pnpm --dir apps/desktop run test:prod:packaged-mcp-status -g "packaged app connects the bundled chrome devtools server"`
