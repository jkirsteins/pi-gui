## ADDED Requirements

### Requirement: Tools loaded during a turn are callable in that turn

When pi's active tool set changes while a `claude-bridge` turn is running, the bundled bridge SHALL give Claude Code the new tool set before it hands Claude Code the result of the tool call that changed it. A tool that `tool_search` loads SHALL be callable by the model later in the same turn, and pi SHALL run it.

#### Scenario: A tool found by tool_search is called in the same turn

- **WHEN** a thread on a `claude-bridge` model has a tool with `deferred` exposure that is not active, the user sends one message, and the model calls `tool_search`, which loads that tool, and then calls the loaded tool
- **THEN** the model request that follows the `tool_search` result declares the loaded tool, pi runs the loaded tool once, and the turn ends with the model's answer, all within that one message
- **Verified by:** `pnpm build:shared && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/claude-bridge-deferred-tools.test.mts "a tool loaded by tool_search is called in the same turn on claude-bridge"`

### Requirement: The model is told the tool name it can call

When a tool call changes pi's active tool set during a `claude-bridge` turn, the bundled bridge SHALL name each newly loaded tool by its Claude-side name, `mcp__custom-tools__<pi name>`, in the result text it hands Claude Code. pi's own history SHALL keep the tool result as pi wrote it.

#### Scenario: The tool_search result names the callable tool

- **WHEN** on a `claude-bridge` model, `tool_search` loads a tool named `mcp__vault__open_vault` during a turn
- **THEN** the `tool_search` result in the next model request names `mcp__custom-tools__mcp__vault__open_vault` and never the bare `mcp__vault__open_vault`, and the `tool_search` result in pi's history still names `mcp__vault__open_vault`
- **Verified by:** `pnpm build:shared && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/claude-bridge-deferred-tools.test.mts "the tool_search result Claude Code receives names the callable tool"`
