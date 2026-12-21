## Why

A thread showed the MCP card for `openrouter`, a server pi-gui ships. The composer refused to send until the server was signed in, reconnected or skipped. Pressing Sign in on the card failed with `pi has not listed MCP server "openrouter" yet. Try again.` So an optional server the user may never use locked the thread, and the button meant to unlock it did not work.

Two problems cause this:

- The folder's MCP state is read in two parts: the `mcp.json` servers (`pi mcp list --json`) and the bundled servers. When one part fails, the app throws away the whole list, so the card cannot find the server it wants to sign in to. A reproduction on the real app shows it: with the MCP hub down, the status read of the bundled `chrome-devtools`-style local server fails, every server vanishes from the list, and Sign in on another server's card shows exactly this error (see `design.md`, Spike 1).
- The card blocks sending up front, whether or not the agent will ever use the server.

## What Changes

- A failed part of the MCP state read no longer hides the servers the other part read. A bundled server whose own status cannot be read is listed as failed with its error. Sign in on the card then finds every server it lists.
- **BREAKING (behaviour):** the MCP card no longer blocks sending. The composer's "MCP servers must be signed in, reconnected or skipped before you can send" notice, the send button's tooltip for it, the Enter-scrolls-to-card behaviour, and main's refusal of the send (window and phone) are removed.
- The MCP card and the sidebar "N MCP servers need attention" badge stay as they are, as notices the user can act on or ignore. The open card's header says "Not needed yet" instead of "Waiting for you".
- A new hold: a tool call of the agent waits before it runs when it names a server whose row on the thread's card is open (needs sign-in or failed), or when it is `request_mcp_server` (below). The row and the card show that the agent is waiting. The hold is settled the same way whatever started it:
  - Sign in, or Check again for a failed server, that reconnects the server in this thread lets the call run, and the same run goes on with the server.
  - Skip ends the wait without running the call, and the agent gets a tool result that says the server is not available in this thread.
  - Stop ends the run as usual.
- A call names a server when the tool name is one of the server's tools (`mcp__<server>__...`) or a word of the call's input contains the server's tool namespace. This covers `tool_search` queries, codemode scripts (`tools.mcp__<server>__x`, `describeNamespace`, `searchTools`) and direct calls.
- A search that does not name the server (for example `tool_search` "model prices" for `openrouter`) is not held. While the thread's card has open rows, every `tool_search` result, and every result of a codemode script that searches, gets a hint: the open servers with their state and description, and the tool `request_mcp_server`.
- `request_mcp_server` (declared to the model only after such a hint, for the rest of the run) waits on the named server's card through that hold. When the server is reconnected, its result says "connected, search again"; after Skip it says `MCP server "<name>" is not available in this thread`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `mcp-sign-in`: the card no longer blocks the composer; a tool call that names a server needing attention waits on the card; searches get a hint about such servers and the agent can ask for one with `request_mcp_server`; a failed part of the state read hides no other server; the card's sign-in, check-again and cross-thread scenarios lose their "composer cannot send" parts.

## Impact

- Main: `apps/desktop/electron/mcp/mcp-status-owner.ts`, `apps/desktop/electron/mcp/mcp-thread-cards.ts`, a new `apps/desktop/electron/mcp/mcp-use.ts`, `apps/desktop/electron/application/app-store.ts`, `apps/desktop/electron/conversation/app-store-composer.ts`, `apps/desktop/electron/remote/phone-commands.ts`, `apps/desktop/electron/main.ts`, `apps/desktop/electron/runtime/runtime-entry.ts`.
- Driver: a small extension in `packages/pi-sdk-driver` (`tool_call` hold, `tool_result` hint, the `request_mcp_server` tool) that asks main about the thread's card. It does not change pi.
- Renderer: `apps/desktop/src/features/conversation/mcp-card.tsx`, `composer-panel.tsx`, `hooks/use-session-composer.tsx`, `hooks/use-mcp-open-card.ts`, `apps/desktop/src/app/App.tsx`, and the i18n files.
- Contracts: `TimelineMcpCard` and `TimelineMcpCardRow` gain a `holding` flag; `McpWorkspaceStatus.readError` may now come with servers.
- Out of scope: how sign-in works in Settings, how pi reports servers that need attention, and the wider MCP add and sign-in rethink (TASK-350).
