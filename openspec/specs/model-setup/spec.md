# model-setup Specification

## Purpose

TBD - created by archiving change first-run-model-setup. Update Purpose after archive.

## Requirements

### Requirement: A first start without a usable maker opens the setup panel

The system SHALL decide once per profile, when the first open project's providers are known, whether the setup panel opens. It SHALL open when no Anthropic or OpenAI plan sign-in or API key is usable and no default model is saved. A key in the environment SHALL count. A Claude Code sign-in through the bundled bridge and a ChatGPT sign-in on the `openai` provider SHALL NOT count. The decision SHALL be saved, so a credential that is removed later does not open the panel.

#### Scenario: The credentials and the saved default decide

- **WHEN** the setup rule gets a profile with no saved decision and, one at a time: no credentials; only a ready `claude-bridge`; only an OAuth sign-in on `openai`; an `anthropic` plan; an `anthropic` API key; an `openai` API key; an `openai-codex` plan; no credentials with a saved default model; and a runtime whose provider list is still empty
- **THEN** the first three open the panel, the next five do not and are saved as done, and the last one leaves the decision open
- **AND** a profile saved as done stays done with no credentials, and a profile saved as open stays open with an `anthropic` API key

### Requirement: The setup panel takes the user from makers to defaults

While it is open, the setup panel SHALL take the place of the message box on the New thread screen. For Anthropic and OpenAI, whichever the user chooses, it SHALL offer the plan sign-in and the API key, but no ChatGPT sign-in on the `openai` provider. It SHALL stay open after a credential is added. It SHALL let the user pick the default model with its billing type and the default effort. "Done" SHALL be enabled only when there is a usable default model.

#### Scenario: A new user sets up Anthropic and starts a thread

- **WHEN** the desktop app starts with an empty profile, one project and a local fake Anthropic server
- **THEN** the New thread screen shows the setup panel and no message box, and "Done" is disabled
- **WHEN** the user chooses OpenAI
- **THEN** the panel shows one sign-in button and one "Set API key" button for OpenAI
- **WHEN** the user chooses Anthropic and saves an API key there
- **THEN** the panel is still open
- **WHEN** the user picks the default model `Anthropic - Haiku 4.5 (latest) - API key` and the effort `low`, presses "Done", and starts a thread without a pick
- **THEN** the thread's request carries `x-api-key` with the saved key, and the thread runs on Haiku 4.5 with the effort `low`

### Requirement: Skip and Done close the setup for good

"Skip" SHALL always be enabled. After "Skip" or "Done" the message box SHALL show, and the panel SHALL NOT come back, also not after a restart.

#### Scenario: A skipped setup stays away

- **WHEN** the desktop app starts with an empty profile and one project, and the user presses "Skip"
- **THEN** the message box shows and the panel is gone
- **WHEN** the user quits and starts the app again
- **THEN** the New thread screen shows the message box and no setup panel
