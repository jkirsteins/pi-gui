# Proposal

## Why

On `claude-bridge` models, a tool that pi's `tool_search` loads cannot be called in the same turn. `tool_search` says "available from your next call", but the bridge gives Claude Code its tool list only when a Claude Code query starts. The rest of the turn runs in that same query. The result names the tool by its pi name, which Claude cannot call: the bridge serves it as `mcp__custom-tools__<pi name>`. This hits every MCP server with deferred exposure: backlog, cloudflare, vercel, chrome-devtools and openrouter. A thread told the user it could not reach their Cloudflare account because of this. The lifecycle plugin works around it by loading 5 backlog tools up front (backlog TASK-104).

## What Changes

- The bundled bridge (a change to `patches/pi-claude-bridge@0.13.2.patch`) sends Claude Code a `tools/list_changed` notification when pi's active tool set changes during a turn. It waits until Claude Code has listed the tools again, and only then hands Claude Code the tool result. A tool that `tool_search` loads is then callable in the same turn.
- In that tool result, the bridge replaces each newly loaded tool's pi name with the name Claude can call (`mcp__custom-tools__<pi name>`). pi's own history keeps pi's text.
- The lifecycle plugin no longer loads the 5 backlog tools up front. Every backlog tool is deferred and found with `tool_search`, like the tools of other deferred servers.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `bundled-claude-bridge`: adds that tools loaded during a turn reach Claude Code in that turn, under the name the model is told.
- `shared-mcp-servers`: the lifecycle's backlog server is registered with every tool deferred, with no per-tool exposure.

## Impact

- `patches/pi-claude-bridge@0.13.2.patch` (regenerated with `pnpm patch`; `pnpm-lock.yaml` records its new hash). Bridge files: `src/mcp-server.ts`, `src/query-state.ts`, `src/index.ts`.
- `plugins/lifecycle/extensions/lifecycle.ts`, `plugins/lifecycle/prompts/backlog.md`, `plugins/lifecycle/test/backlog-mcp.test.ts`.
- New test `packages/pi-sdk-driver/test/claude-bridge-deferred-tools.test.mts`. It runs the real Claude Code binary from the pinned Agent SDK against a fake Anthropic API on localhost, so it needs no sign-in, no network and no model spend.
- No bridge upgrade. Upstream 0.13.3 does not fix this.
- A user whose own settings install `pi-claude-bridge` replaces the bundled, patched copy and keeps the bug. This change does not touch user settings.
