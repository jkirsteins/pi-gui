# Proposal

## Why

When a thread starts and an MCP server needs sign-in or failed to connect, pi shows "MCP servers need attention ... Run /mcp to fix." In pi-gui that is a toast that disappears after 6 seconds, and `/mcp` there only prints text. The thread then keeps working without those servers. The fix from `mcp-sign-in-ui` (Settings > MCP servers and the sidebar badge) works, but nothing in the thread itself asks the person to act, and nothing stops them from continuing without the servers.

## What Changes

- pi's "MCP servers need attention" warning no longer shows as a toast. pi-gui puts an MCP card into that thread's transcript instead, listing each server named in the warning.
- A server that needs sign-in gets a Sign in button on the card, using the same sign-in as Settings. A failed server shows pi's error and a Check again button, which reconnects the server in the thread. Every server row has Skip, which applies to this thread only.
- While any row on the card is unresolved, the composer cannot send in that thread and says why. A turn already running is not stopped.
- A row resolves when its server is connected or skipped. Signing in or reconnecting from one thread's card resolves the same server's row in every other thread that shows it.
- The card stays in the transcript after it is resolved, showing how each server was resolved.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `mcp-sign-in`: adds the in-thread MCP card that replaces pi's warning toast, blocks the composer until every listed server is connected or skipped, and stays in sync across threads.

## Impact

- `apps/desktop/electron`: recognizing pi's MCP warning, per-thread card state, inserting the card into the published transcript, running `/mcp reconnect` in threads, refusing composer sends while blocked, IPC for card actions.
- `apps/desktop/src`: the card component in the transcript and the composer's blocked state.
- Tests: a new core Electron spec reusing the OAuth MCP server, stub browser and scripted model fixtures from `mcp-sign-in-ui`.
- No change to pi, to `mcp.json`, or to pi's session files.
