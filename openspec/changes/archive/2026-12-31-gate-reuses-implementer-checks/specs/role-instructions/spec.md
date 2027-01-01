## ADDED Requirements

### Requirement: The implementer makes its final pass with check_gate

The implementer's instructions SHALL tell it to make its final pass over the scenario checks in the build stage with `check_gate` into `pr`, not by hand, once every scenario passes and is pushed.

#### Scenario: The final pass goes through check_gate

- **WHEN** `plugins/lifecycle/prompts/implementer.md` is read
- **THEN** the line right after the one that starts with "- After each scenario passes:" says to make the final pass over the scenario checks in the build stage with `check_gate` and `stage: "pr"`, not by hand, when every scenario passes and is pushed, also when `tasks.md` asks for a final run of every check
- **AND** the same line says that the gate into `pr` then skips every check that passed on the same code, and to fix, commit, push and call `check_gate` again when something fails
