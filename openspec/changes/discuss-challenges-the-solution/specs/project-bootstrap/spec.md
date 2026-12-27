## ADDED Requirements

### Requirement: The bootstrap thread challenges the solution before it picks a stack

The bootstrap instructions SHALL tell the agent, before its other cards, to separate the need from the solution the user named and to compare that solution with the cheapest different one. When the cheaper one meets the need, they SHALL make the choice the first card. They SHALL tell the agent to judge both only against the need, to skip the card when there is no real alternative, and to accept the user's choice.

#### Scenario: The challenge comes first in the interview

- **WHEN** the bootstrap instructions are built
- **THEN** the text contains "Platform, technology and look are part of that solution unless the user says why they need them", "the cheapest different solution that meets the need", "code to write, setup and admin work, and who can use it", "your first card", "Judge both only against the need", "skip this card" and "accept it and move on"
- **AND** "Challenge the solution before you choose a stack" comes after "## 1. Interview first" and before "Ask with ask_user cards"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/bootstrap-instructions.spec.ts -g "the bootstrap instructions challenge the solution before the stack"`
