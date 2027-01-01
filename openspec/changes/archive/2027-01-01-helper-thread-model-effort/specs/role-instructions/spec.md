## ADDED Requirements

### Requirement: The lead sets a helper's model or effort only when the user asks

The lead's instructions SHALL say that `create_child_thread` takes `model` and `effort` for a helper, and that the lead gives them only when the user asks for them and leaves them out in every other case. They SHALL name `create_child_thread` among the tools that take `lead_decisions`.

#### Scenario: The lead's instructions cover helper settings

- **WHEN** the lead's instructions (`plugins/lifecycle/prompts/lead.md`) are read
- **THEN** one line names `create_child_thread`, `model`, `effort` and a helper, and says to give them only when the user asks and to leave them out otherwise
- **AND** the line about "You decide" names `create_child_thread` as a tool that takes `lead_decisions`
