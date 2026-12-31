## Why

A thread stops and shows an MCP sign-in card for a server that the agent never asked for. The app guesses: when any word in a tool call's input contains the name of a signed-out server, it holds the call. A report that only mentioned "OpenRouter" was held until its script timed out after 900 s, was not saved, and left a waiting card behind after the run ended.

The card was meant to stop a run only when the agent asks for a server. The agent can ask with `request_mcp_server`, and a hidden note tells it which servers need the user.

## What Changes

- The guess is removed. Only `request_mcp_server` makes a run wait for an MCP server. Every other tool call runs at once, whatever its input says.
- Sign in, Check again, Skip, Stop and the phone card work as before for a run that waits.
- A new command asks real models to do small tasks. It fails when a model does not ask for a server it needs, or asks for one it does not need. It runs on demand on this Mac, not in CI.
- The note and the tool description keep their text: the three models tested asked for the right server in all 30 runs that needed one, and never asked in the other 27.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `mcp-sign-in`: only a request makes a run wait. The rule for "which tool calls name a server" is removed. Real models are tested for asking.

## Impact

- `packages/pi-sdk-driver/src/mcp-attention.ts` and `index.ts`: the `tool_call` handler, the host's `wait`, and the types `McpUseRequest` and `McpUseAnswer` go away.
- `apps/desktop/electron`: `mcp/mcp-use.ts`, `mcp/mcp-thread-cards.ts`, `runtime/runtime-entry.ts`, `application/app-store.ts` lose the same path.
- New: `apps/desktop/scripts/mcp-request-eval/` and the script `eval:mcp-request`.
- Tests that started a wait by naming a server start it with `request_mcp_server`.
- Not changed: the notice card in threads, the sidebar badge, Settings, how sign-in works, the phone protocol.
