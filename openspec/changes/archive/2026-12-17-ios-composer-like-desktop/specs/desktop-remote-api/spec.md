## ADDED Requirements

### Requirement: Thread summaries carry the session's model and thinking level

The projection SHALL set a thread summary's `model` to `<provider>:<model id>` when the session's config has both, and its `thinking_level` to the config's thinking level when it has one. It SHALL leave each field out otherwise.

#### Scenario: A thread summary carries the session's model and thinking level

- **WHEN** the state has one session whose config has the provider "claude-bridge", the model id "claude-opus-5-5" and the thinking level "medium", and one session without a config
- **THEN** the first summary has `model` "claude-bridge:claude-opus-5-5" and `thinking_level` "medium", and the second summary has neither key
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "a thread summary carries the session's model and thinking level"`
