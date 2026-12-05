## Why

Claude usage from pi should count against the Claude plan, never against paid extra usage. pi-claude-bridge runs Claude Code through Anthropic's Agent SDK with Claude Code's own sign-in, which draws from the plan. And if a response is ever billed to extra usage anyway, that must be visible in the UI.

## What Changes

- Every role's model moves from the `anthropic` provider to the `claude-bridge` provider (pi-claude-bridge 0.13.2). The models themselves do not change: Sonnet 5.5 for the implementer, Opus 5.5 for everything else.
- A new extension reads Anthropic's plan-usage headers from every response and shows a lasting warning, plus one notice, while responses are billed to extra usage. The warning clears when responses count against the plan again.

## Capabilities

### New Capabilities

- `usage-warning`: tells plan usage from extra usage and warns in the UI when extra usage is billed.

### Modified Capabilities

- `role-models`: the provider every role runs through.

## Impact

- `plugins/lifecycle/roles.json`, a new extension `plugins/lifecycle/extensions/usage-warning.ts`.
- Requires the `pi-claude-bridge` pi package and a Claude Code sign-in (`claude auth login`).
