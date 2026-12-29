## MODIFIED Requirements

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
