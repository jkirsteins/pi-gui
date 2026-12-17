## MODIFIED Requirements

### Requirement: Child thread rows show the mark

The system SHALL draw the mark on the sidebar row of every child thread with a sidebar row (task workers' pills draw it instead), labelled "Claude model", "OpenAI model" or "Model" for assistive technology, and SHALL draw no mark on top-level thread rows. A child thread whose saved session has not recorded a model provider SHALL show the generic mark. The mark SHALL follow the thread's current model, and SHALL be known at launch from the thread's saved session without the thread being opened.

#### Scenario: Marks at launch

- **WHEN** the app launches with a parent thread whose saved session selected `claude-bridge/claude-opus-5-5`, and six child threads under it whose saved sessions last selected `claude-bridge/claude-sonnet-5-5`, `anthropic/claude-sonnet-5-5`, `openai-codex/gpt-6.2-sol`, `openai/gpt-5`, `kimi-coding/kimi-k2`, and no model at all, and the parent is expanded without opening any child
- **THEN** the two Claude-provider children each show one mark labelled "Claude model", the two OpenAI-provider children each show one mark labelled "OpenAI model", the `kimi-coding` child and the child with no model each show one mark labelled "Model", and the parent's row shows no mark
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-model-mark --grep "child threads show the mark of their saved model at launch"`

#### Scenario: Mark follows a model change

- **WHEN** the app is open, a child thread shows the Claude mark, and that thread's model is switched to a model of provider `openai` through the composer's model picker
- **THEN** the child's row shows the mark labelled "OpenAI model" and no longer the Claude mark
- **Verified by:** `pnpm --filter @pi-gui/desktop run test:core:sidebar-model-mark --grep "a child thread's mark follows a model change"`

