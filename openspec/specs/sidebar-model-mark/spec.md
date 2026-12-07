# sidebar-model-mark Specification

## Purpose

Shows on each child thread row in the sidebar which vendor's model the thread runs on, so the user can tell Claude workers from OpenAI workers at a glance.

## Requirements

### Requirement: Providers map to a vendor mark

The system SHALL show the Claude mark for a thread whose model provider is `anthropic` or `claude-bridge`, the OpenAI mark for provider `openai` or `openai-codex`, and no mark for any other provider or when the provider is not known.

#### Scenario: Provider to mark

- **WHEN** the mark is looked up for providers `anthropic`, `claude-bridge`, `openai`, `openai-codex`, `kimi-coding` and no provider
- **THEN** the results are Claude, Claude, OpenAI, OpenAI, none and none
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/model-mark.spec.ts --grep "providers map to the Claude mark, the OpenAI mark or none"`

### Requirement: Child thread rows show the mark

The system SHALL draw the mark on the sidebar row of every child thread, labelled "Claude model" or "OpenAI model" for assistive technology, and SHALL draw no mark on top-level thread rows. The mark SHALL follow the thread's current model, and SHALL be known at launch from the thread's saved session without the thread being opened.

#### Scenario: Marks at launch

- **WHEN** the app launches with a parent thread whose saved session selected `claude-bridge/claude-opus-5-5`, and two child threads under it whose saved sessions last selected `claude-bridge/claude-sonnet-5-5` and `openai-codex/gpt-6.2-sol`, and the parent is expanded without opening either child
- **THEN** the first child's row shows a mark labelled "Claude model", the second child's row shows a mark labelled "OpenAI model", and the parent's row shows no mark
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-model-mark --grep "child threads show the mark of their saved model at launch"`

#### Scenario: Mark follows a model change

- **WHEN** the app is open, a child thread shows the Claude mark, and that thread's model is switched to a model of provider `openai` through the composer's model picker
- **THEN** the child's row shows the mark labelled "OpenAI model" and no longer the Claude mark
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-model-mark --grep "a child thread's mark follows a model change"`
