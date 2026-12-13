# Design

## Context

See proposal.md for the problem. The facts that shape the fix:

- pi-gui bundles `pi-claude-bridge@0.13.2` with `patches/pi-claude-bridge@0.13.2.patch`. The bridge runs each pi turn as one Claude Code query, through the Agent SDK `0.3.321` (Claude Code `2.1.321`).
- The bridge serves pi's tools to Claude Code from an in-process MCP server named `custom-tools`. It builds the server from `context.tools` once, when a query starts (`buildMcpServers` in `src/index.ts`). A tool result later in the turn goes into the same query (the tool-result route in `streamClaudeAgentSdk`). The server never sends `tools/list_changed` (`src/mcp-server.ts`).
- pi's `tool_search` activates the tools it finds with `setActiveTools`. Before the next provider call, pi declares the change in a system message. The bridge's `toBridgeContext` turns those messages back into `context.tools`. So on the tool-result call, `context.tools` already holds the loaded tool. The bridge ignores it.
- The bridge also hides every tool_use for a name it does not serve (`piToolNameFor` returns nothing). It reads the served names from the `customToolNameToPi` map, which it builds once per query and passes to `consumeQuery`.

## Goals / Non-Goals

**Goals:**

- A tool that pi loads during a turn reaches Claude Code before the next model request of that turn.
- The model reads the Claude-side name of a loaded tool in the result of the call that loaded it.

**Non-Goals:**

- Claude Code's own tool search for pi's tools (see Decision 1).
- Changes to pi's `tool_search` or other pi-mono code.
- A bridge upgrade. 0.13.3 does not change this path.
- A user's own installed bridge, which replaces the bundled copy.

## Spikes

All spikes ran outside the worktree, in `/tmp/spike-td`, with the Agent SDK `0.3.321` and its Claude Code binary from the primary checkout.

1. **Does Claude Code defer tools from an in-process SDK MCP server?** Yes, when its `ToolSearch` tool is enabled. An in-process server served 1 tool marked `_meta["anthropic/alwaysLoad"]: true` and 31 plain tools, with `tools: ["ToolSearch"]`. The Claude Code debug log said "Dynamic tool loading: 0/31 deferred tools included", so only the marked tool was sent in full. A real model (claude-haiku-5-5) called `ToolSearch` with `select:<name>`, got a `tool_reference`, and called the deferred tool in the same query. With `tools: []`, as the bridge runs today, the log says "Tool search disabled: ToolSearchTool is not available" and every tool is sent in full.
2. **Can pi run a tool that Claude Code loads by itself?** No. A pi-agent-core `Agent` started a turn with tool `a`. During the stream it set its tools to `a` and `b`, and the stream called `b`. The result was "Tool b not found". pi takes a tool snapshot per model request (`createContextSnapshot` in `agent.js`, `prepareToolCall` in `agent-loop.js`), so a tool activated during the stream cannot run for that message.
3. **Does Claude Code honour `tools/list_changed` in the middle of a query?** Yes. With `tools: []`, a tool handler sent the notification. The log said "Received tools/list_changed notification, refreshing tools", and Claude Code called `tools/list` again.
4. **Is the refreshed tool in the very next request?** Only if the tool result waits for the re-list. A fake Anthropic API recorded every request. When the handler returned at once, the refresh landed 5 ms before the next request, and that request did not declare the new tool. When the handler waited until Claude Code had called `tools/list` again, the next request declared it (with `defer_loading: true`), carried a `tool_addition` block that names it, and a system note "The following tools just became available and are ready to use: mcp__custom-tools__...". The fake model then called it, and Claude Code ran it.
5. **Does a real model get the schema and the right name?** Yes, 2 runs out of 2 with the real API and the wait in place. The new tool had a required argument whose only valid value was written in the schema. The tool result gave only the bare pi name, as `tool_search` does today. The model called `mcp__custom-tools__mcp__vault__open_secret_vault` with the value from the schema.
6. **End to end through pi.** A real pi session loaded the unpatched bridge, `tool_search`, a `deferred` test tool and the real Claude Code binary, against the fake API. It reproduced the bug: the request after `tool_search` did not declare the tool. A throwaway copy of the bridge with the fix in this design passed: the next request declared the tool, pi ran it once, and the turn ended in one message. The `tool_search` result in that request named `mcp__custom-tools__mcp__vault__open_vault`, while pi's history kept `mcp__vault__open_vault`. A second user message then resumed the same Claude Code session (`syncResult: path=reuse`, common prefix 6), so the change does not break the bridge's session reuse.
7. **The test can run without sign-in.** Claude Code accepted `ANTHROPIC_BASE_URL` set to the fake API and a fake `ANTHROPIC_API_KEY`, with a throwaway `CLAUDE_CONFIG_DIR`. A raw JSON schema works as a test tool's parameters.

## Decisions

### 1. Send `tools/list_changed`, not Claude Code's own tool search

The user preferred to give Claude Code every pi tool and let its `ToolSearch` load them (spike 1 shows it can). Spike 2 rules it out. A tool that Claude Code loads by itself is not active in pi, so pi answers "Tool X not found". To make it work, the bridge would have to activate tools in pi from inside the stream, which reaches pi only at the next model request. Or it would have to hide Claude Code's `ToolSearch` turns from pi's history, which breaks the bridge's session recording. Both need pi-mono changes or deep bridge work. The agreed fallback needs neither: pi stays the only place that decides the active tools, and the bridge follows it.

### 2. Follow `context.tools` on every tool-result call, and wait for the re-list

On the tool-result route, before it hands Claude Code the results, the bridge looks for names in `context.tools` that it does not serve yet. When there are any, it adds them to its server's tool list, sends `tools/list_changed`, and waits until Claude Code calls `tools/list` again. Then it hands over the results. Spike 4 shows the wait is needed. The wait has a 5 second limit. After that the bridge hands over the results anyway, so a Claude Code that ignores the notification (for example a user's own `pathToClaudeCodeExecutable`) gets today's behaviour instead of a stuck turn. The sync only adds tools, it never removes one (review fix round 1). Claude Code may already have issued a call to a tool that pi has just deactivated, and pi may already have queued a result for it. Removing the tool would answer that call with "Unknown tool", which the bridge treats as a fatal rejection. A deactivated tool stays served until the next fresh query, as before this change, and pi answers a call to it with its own recoverable "not found" result. The bridge updates its name maps in place, because `consumeQuery` holds the same map objects. Without that, the bridge would hide the new tool's tool_use.

### 3. Rename newly loaded tools in the result handed to Claude Code

Only in the results of `tool_search` calls, the bridge rewrites each entry line `- <pi name>:` of a tool it serves to `- mcp__custom-tools__<pi name>:`. It does this on every tool-result call, whether or not the server gained a tool, so a tool that `tool_search` loads again after pi deactivated it is renamed too (review fix round 2). pi's `tool_search` lists every loaded tool on such a line. Every other result, and every other mention of the name, is handed over unchanged (review fix round 1: a sibling result such as a file read may legitimately contain the bare name). The bridge finds the `tool_search` calls by the `toolName` of pi's `toolResult` messages. pi's history keeps pi's text, because the bridge builds its own copies of the results (`extractAllToolResults`).

Alternatives considered:

- One in-process server per MCP namespace, so the Claude-side name equals the pi name. Rejected: servers are fixed per query, so a namespace that appears mid-turn would need `setMcpServers`. It also renames every tool, which changes every stored Claude Code session.
- Change pi's `tool_search` to report provider names. Rejected: out of scope (pi-mono).
- Rely on Claude Code's own "just became available" note. It worked in spike 5, but the model would still read two different names. The user asked for one.

### 4. Test with the real Claude Code binary against a fake Anthropic API

The behaviour depends on Claude Code itself: it must re-list and declare the tool. Only the real binary proves that. A fake API on localhost makes the run deterministic, offline and free. The test loads the bundled bridge into a plain pi session (`createAgentSession`), not through the driver. It sets `PI_GUI_CLAUDE_EXECUTABLE` to the pinned SDK binary, so a `claude` on the machine's `PATH` is never used. The bridge passes pi's whole environment to Claude Code, so the test first removes every Claude, Anthropic, cloud-backend and proxy variable it inherits, and checks that the fake API received only its own key (review fix round 1). It never restores them: each test file runs in its own process, so a turn that starts after cleanup still sees only the fake API and key. `CLAUDE_CODE_MAX_RETRIES=0` makes such a turn fail at once instead of retrying for minutes (review fix round 3). CI installs that binary: pnpm installs the Agent SDK's platform package for the runner, and `pnpm check` runs the pi-sdk-driver tests.

### 5. Drop the lifecycle's always-loaded backlog tools

With the fix, a backlog tool that `tool_search` loads is callable in the same turn, so the lifecycle no longer needs to load `task_create`, `task_list`, `task_search`, `task_view` and `task_edit` up front. It drops `toolExposure`, and the prompt line that names those tools now says to load them with `tool_search`.

## Risks / Trade-offs

- [Claude Code changes how it treats `tools/list_changed`] -> The end-to-end test runs the pinned binary in CI, so an SDK bump that breaks this fails the build.
- [Claude Code on Bedrock, Vertex or with `ENABLE_TOOL_SEARCH=false` declares new tools another way] -> The spikes covered the first-party API and a custom base URL only. The wait and the rename do not depend on the request shape. If such a setup does not declare the tool, the turn behaves as it does today.
- [A turn waits up to 5 seconds when Claude Code never re-lists] -> This happens only when the tool set changed, and only with a Claude Code that ignores the notification.
- [Users who install their own `pi-claude-bridge` keep the bug] -> Out of scope. The lead tells the user. The patch can be offered upstream later.
- [Without the always-loaded backlog tools, each backlog use costs one `tool_search` call] -> This is the same cost as every other deferred server, and it keeps the tool list small.
