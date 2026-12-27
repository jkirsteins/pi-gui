## Why

Claude Opus 5.6 and Sonnet 5.6 are out, but pi-gui cannot offer them. The pi it ships (1.8.0) does not know them, so the bundled Claude bridge does not list them either. Every lifecycle role still runs on Opus 5.5 or Sonnet 5.5. Backlog task: TASK-506.

## What Changes

- Upgrade `@earendil-works/pi-ai` and `@earendil-works/pi-coding-agent` from 1.8.0 to 1.12.0 in `packages/pi-sdk-driver` and `apps/desktop`. pi-ai 1.12.0 has `claude-opus-5-6` and `claude-sonnet-5-6` in its anthropic catalog. pi-coding-agent 1.12.0 pins pi-ai 1.12.0, so both move together.
- Upgrade the bundled `pi-claude-bridge` from 0.13.2 to 0.13.4. 0.13.4 serves both 5.6 models at 1M context. Port pi-gui's bridge patch to 0.13.4.
- Fix the two driver tests that pi 1.12 breaks: pi now appends a `<model>` section to every system prompt, also to a custom one.
- Switch the role table: lead, designer, gate and the reviewer's fallback go to `claude-bridge/claude-opus-5-6`; implementer and babysitter go to `claude-bridge/claude-sonnet-5-6`. Update the role tests.
- The 5.5 models stay registered and selectable. Saved thread models do not change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `bundled-claude-bridge`: the bundled bridge offers Opus 5.6 and Sonnet 5.6 with the same 1M context as 5.5, and the composer can select them.
- `role-models`: the role table defaults and the reviewer fallback move from the 5.5 models to the 5.6 models.
- `mcp-sign-in`: pi 1.12 broke the search hint (its `codemode` tool no longer reports which tools a script reaches). On the user's decision (review round 3), `request_mcp_server` is always declared, and a hidden note at the start of a run tells the agent which MCP servers need the user when that list changes. `request_mcp_server` for a server with no open row answers at once with one sentence and the current list. Review round 4 changed that answer for an unknown name. It used to be `This thread has no MCP server named "<name>".`. Now it is the same `MCP server "<name>" does not need sign-in or a reconnect in this thread.` answer that a configured server gets. The app cannot tell an unknown name from a configured server while the folder's server list is not read yet, so an answer that claimed the name is unknown could be wrong. The list in the answer names the servers that do need the user.

## Impact

- `packages/pi-sdk-driver/package.json`, `apps/desktop/package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `patches/`.
- `plugins/lifecycle/roles.json`, lifecycle tests.
- Driver tests `bundled-claude-bridge.test.mts`, `thread-title-generator.test.mts`, `workspace-icon-picker.test.mts`.
- A new desktop core spec `apps/desktop/tests/core/claude-bridge-models.spec.ts`.
- Not changed: the `switch_worker_model` description example in `plugins/lifecycle/extensions/lifecycle.ts` (it names `claude-opus-5-5` only as an example of the id format), the OpenAI reviewer model, the Haiku 5.5 title model, effort defaults, models saved on threads, the user's own `defaultModel`, archived changes and backlog tasks.
