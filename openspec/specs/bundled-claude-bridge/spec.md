# bundled-claude-bridge Specification

## Purpose

Defines the Claude bridge pi-gui ships, so `claude-bridge/...` models, which the lifecycle's roles and gate check use, work on any profile without the user installing a pi package, while a user's own copy and own settings still take precedence.

## Requirements

### Requirement: The bundled bridge registers its models on a fresh profile

The system SHALL load its bundled `pi-claude-bridge` in every thread and in the runtime that lists models, so the `claude-bridge` provider and its models are registered when the agent dir lists no packages.

#### Scenario: Fresh agent dir

- **WHEN** a session and the model list are loaded with an agent dir whose settings list no packages, and the bundled bridge is switched on
- **THEN** the `claude-bridge` provider is registered with at least one model, including `claude-opus-5-5`, in both the session and the model list, and exactly one bridge extension is loaded
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "the bundled bridge registers claude-bridge models with no user packages" packages/pi-sdk-driver/test/bundled-claude-bridge.test.mts`

### Requirement: The bundled bridge runs the claude installed on the machine

The system SHALL point the bundled bridge at the first executable named `claude` on the app's `PATH`, and SHALL leave a `pathToClaudeCodeExecutable` set in the user's `claude-bridge.json` in force.

#### Scenario: claude found on PATH

- **WHEN** a stand-in `claude` script is the only `claude` on `PATH` and a turn runs on a `claude-bridge` model
- **THEN** the stand-in is launched with that model's `--model` argument
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "the bundled bridge launches the claude found on PATH" packages/pi-sdk-driver/test/bundled-claude-bridge.test.mts`

#### Scenario: The user's own claude path wins

- **WHEN** the user's `claude-bridge.json` sets `pathToClaudeCodeExecutable` to one stand-in script and another stand-in is the `claude` on `PATH`, and a turn runs on a `claude-bridge` model
- **THEN** only the script named in `claude-bridge.json` is launched
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "a claude path in the user's claude-bridge.json wins over the one on PATH" packages/pi-sdk-driver/test/bundled-claude-bridge.test.mts`

### Requirement: A user's own copy replaces the bundled bridge

The system SHALL NOT load the bundled bridge in a session or model list where another copy of `pi-claude-bridge` is loaded, whatever source or scope that copy comes from.

#### Scenario: User package listed in settings

- **WHEN** the agent dir's settings list a local package whose `package.json` is named `pi-claude-bridge`
- **THEN** exactly one bridge extension is loaded, it is the user's copy, and the `claude-bridge` provider is registered
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "a user's own pi-claude-bridge replaces the bundled one" packages/pi-sdk-driver/test/bundled-claude-bridge.test.mts`

### Requirement: The bundled bridge has a built-in switch

The system SHALL list the bundled bridge in Settings > Extensions as the built-in "Claude bridge" with the app-wide built-in switch, and SHALL NOT load it while it is switched off.

#### Scenario: Switched off

- **WHEN** the "Claude bridge" built-in is switched off and a session and the model list are loaded with an agent dir that lists no packages
- **THEN** no bridge extension is loaded and no `claude-bridge` model is registered
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "a switched-off bundled bridge is not loaded" packages/pi-sdk-driver/test/bundled-claude-bridge.test.mts`

#### Scenario: Listed in Settings

- **WHEN** the user opens Settings > Extensions with the bundled bridge enabled for the test
- **THEN** a built-in named "Claude bridge" is listed and switched on, and switching it off keeps it listed as switched off
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/claude-code-check.spec.ts -g "Claude bridge is a built-in with a switch"`

### Requirement: Claude Code problems are shown before a model call fails

The system SHALL, at startup and when the user asks to check again, run `claude auth status` while the bundled bridge is switched on, and SHALL show a sidebar badge that opens Settings > Providers, with a notice saying what to do, when `claude` is not found or reports it is not logged in. It SHALL show no badge when `claude` reports it is logged in or the bundled bridge is switched off.

#### Scenario: claude not installed

- **WHEN** the app starts with no `claude` on `PATH`
- **THEN** the sidebar shows the Claude Code badge, clicking it opens Settings > Providers, and the notice says Claude Code is not installed and how to install it
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/claude-code-check.spec.ts -g "a missing claude shows the badge and how to install it"`

#### Scenario: claude not logged in, then logged in

- **WHEN** the app starts with a stand-in `claude` that reports `"loggedIn": false` and exits 1, and after the stand-in is changed to report `"loggedIn": true` the user clicks "Check again" in the notice
- **THEN** the badge and a notice telling the user to run `claude auth login` are shown at first, and after "Check again" the badge and the notice are gone
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/claude-code-check.spec.ts -g "a logged-out claude shows the badge until a check finds it logged in"`

#### Scenario: Switched off

- **WHEN** the app starts with no `claude` on `PATH` and the "Claude bridge" built-in switched off
- **THEN** no Claude Code badge is shown and Settings > Providers shows no Claude Code notice
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:e2e:runner -- apps/desktop/tests/core/claude-code-check.spec.ts -g "no Claude Code badge while the bridge is switched off"`

### Requirement: The packaged app carries the pinned bridge without the native binary

The system SHALL package exactly the `pi-claude-bridge` version pinned in the repository and SHALL NOT package any of the Agent SDK's native platform packages, and the packaged app SHALL register `claude-bridge` models on a fresh profile.

#### Scenario: Packaged app on a fresh profile

- **WHEN** the app is packaged and started with an empty agent dir
- **THEN** the packaged `pi-claude-bridge` version equals the exact version pinned in `packages/pi-sdk-driver/package.json`, no `@anthropic-ai/claude-agent-sdk-<platform>` package is inside the app, and the model list offers `claude-bridge` models
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:prod:packaged-claude-bridge`

### Requirement: Tools loaded during a turn are callable in that turn

When pi's active tool set changes while a `claude-bridge` turn is running, the bundled bridge SHALL give Claude Code the new tool set before it hands Claude Code the result of the tool call that changed it. A tool that `tool_search` loads SHALL be callable by the model later in the same turn, and pi SHALL run it.

#### Scenario: A tool found by tool_search is called in the same turn

- **WHEN** a thread on a `claude-bridge` model has a tool with `deferred` exposure that is not active, the user sends one message, and the model calls `tool_search`, which loads that tool, and then calls the loaded tool
- **THEN** the model request that follows the `tool_search` result declares the loaded tool, pi runs the loaded tool once, and the turn ends with the model's answer, all within that one message
- **Verified by:** `pnpm build:shared && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/claude-bridge-deferred-tools.test.mts "a tool loaded by tool_search is called in the same turn on claude-bridge"`

### Requirement: The model is told the tool name it can call

When `tool_search` loads tools during a `claude-bridge` turn, the bundled bridge SHALL list each newly loaded tool by its Claude-side name, `mcp__custom-tools__<pi name>`, in the `tool_search` result it hands Claude Code. The bridge SHALL hand Claude Code every other tool result unchanged. pi's own history SHALL keep every tool result as pi wrote it.

#### Scenario: The tool_search result names the callable tool

- **WHEN** on a `claude-bridge` model, the model calls `tool_search`, which loads a tool named `mcp__vault__open_vault`, and in the same message calls another tool whose result text contains `mcp__vault__open_vault`
- **THEN** in the next model request, the `tool_search` result lists the tool exactly as `mcp__custom-tools__mcp__vault__open_vault` and does not list the bare `mcp__vault__open_vault`, and the other tool's result is exactly the text that tool returned; the `tool_search` result in pi's history still lists `mcp__vault__open_vault`
- **Verified by:** `pnpm build:shared && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/claude-bridge-deferred-tools.test.mts "the tool_search result Claude Code receives names the callable tool"`

### Requirement: The bundled bridge offers Opus 5.6 and Sonnet 5.6 with long context

The system SHALL register `claude-opus-5-6` and `claude-sonnet-5-6` under both the `claude-bridge` and the `anthropic` providers, in every session and in the model list, next to the 5.5 models. Through the bridge each 5.6 model SHALL get the same context window as its 5.5 version, and a turn on it SHALL ask `claude` for the 1M context.

#### Scenario: Both 5.6 models are listed next to 5.5

- **WHEN** a session and the model list are loaded with an agent dir whose settings list no packages, and the bundled bridge is switched on
- **THEN** the model list holds `claude-opus-5-6`, `claude-sonnet-5-6`, `claude-opus-5-5` and `claude-sonnet-5-5` under both `claude-bridge` and `anthropic`, and in the session the `claude-bridge` models `claude-opus-5-6` and `claude-sonnet-5-6` have the context window 1000000, the same as `claude-opus-5-5` and `claude-sonnet-5-5`
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "the bundled bridge offers Opus 5.6 and Sonnet 5.6 at the 5.5 context window" packages/pi-sdk-driver/test/bundled-claude-bridge.test.mts`

#### Scenario: A turn on a 5.6 model asks for 1M context

- **WHEN** a stand-in `claude` script is the only `claude` on `PATH`, and one turn runs on `claude-bridge/claude-opus-5-6` and one on `claude-bridge/claude-sonnet-5-6`
- **THEN** the stand-in is launched with `--model=claude-opus-5-6[1m]` and with `--model=claude-sonnet-5-6[1m]`
- **Verified by:** `pnpm build:shared && node --test --test-name-pattern "a turn on Opus 5.6 or Sonnet 5.6 asks claude for 1M context" packages/pi-sdk-driver/test/bundled-claude-bridge.test.mts`

#### Scenario: The composer selects Opus 5.6 on the bridge

- **WHEN** the desktop app starts with the bundled bridge on, a logged-in stand-in `claude` on `PATH`, no `anthropic` credential, and the enabled models `claude-bridge/claude-opus-5-6` and `claude-bridge/claude-sonnet-5-6`, and the user opens the composer's model picker in a new thread and picks "Opus 5.6"
- **THEN** the picker lists "Opus 5.6" and "Sonnet 5.6" under `Anthropic - Plan`, and after the pick the composer's model button reads `Anthropic - Opus 5.6 - Plan`
- **AND** after the stand-in is changed to report `"loggedIn": false` and the app is started again, the New thread screen offers no model under `Anthropic - Plan`
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:claude-bridge-models`
