## ADDED Requirements

### Requirement: The projection sends each task pill's provider

Each pill in a lead's `task_threads` SHALL carry `provider`: its thread's `config.provider`, or else its `modelProvider`. This is the same source the desktop pill row uses for its model mark. A pill whose thread has neither SHALL have no `provider`.

#### Scenario: Task pills carry their thread's provider

- **WHEN** the projection is built from a state with a worktree workspace W that uses OpenSpec, holding a lead thread L with `config.provider` "claude-bridge" and child links to a designer D with `config.provider` "openai" and `modelProvider` "anthropic", an implementer I with no `config` and `modelProvider` "anthropic", and a helper H with neither
- **THEN** L's `task_threads` pills have the `provider` values: L "claude-bridge", D "openai", I "anthropic"
- **AND** the pill of H has no `provider` key
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/phone-projection.spec.ts -g "task pills carry their thread's provider"`
