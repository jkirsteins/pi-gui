# Proposal

## Why

When an MCP server in `mcp.json` needs a browser sign-in, every pi-gui thread shows "MCP servers need attention ... Run /mcp to fix." In pi-gui `/mcp` only prints a text status, because pi's interactive MCP manager exists only in the terminal UI. pi-gui offers no way to see which servers are connected or to sign in. Today the user has to leave the app and run `pi mcp login <server>` in a terminal.

## What Changes

- Settings > MCP servers shows each enabled server's live connection state: connected (with tool count), needs sign-in, or failed (with pi's error). The state comes from pi itself, not from reading config.
- Each server that needs sign-in gets a Sign in button. It opens the browser and shows that the app is waiting, with the sign-in link and a Cancel button. Signed-in servers get a Sign out button. A "Check again" button re-reads the state.
- A persistent badge at the bottom of the sidebar shows how many MCP servers need attention (needs sign-in or failed). Clicking it opens Settings > MCP servers. It is hidden when nothing needs attention.
- A sign-in done in the app is stored where pi stores all MCP sign-ins (`mcp-auth.json` in the agent directory). Every thread, including threads already open, and the pi CLI use it with no restart.
- pi-gui does this by running pi's own `pi mcp list --json`, `pi mcp login` and `pi mcp logout` commands from the bundled pi. pi's runtime is not forked or patched.

## Capabilities

### New Capabilities

- `mcp-sign-in`: Showing MCP server connection state in the desktop app, signing in to and out of OAuth MCP servers from the app, and the sidebar alert for servers that need attention.

### Modified Capabilities

None.

## Impact

- `packages/pi-sdk-driver`: a small helper that finds the bundled pi CLI and runs its `mcp` subcommands.
- `apps/desktop/electron`: main-process status, sign-in and sign-out handling, new IPC channels and preload methods.
- `apps/desktop/src`: the Settings MCP section (state and buttons) and the sidebar badge.
- Tests: a local fake OAuth MCP server fixture and a stub browser for the core Electron lane, and one packaged-app test.
- No change to pi, to `mcp.json`, or to how threads load MCP servers.
