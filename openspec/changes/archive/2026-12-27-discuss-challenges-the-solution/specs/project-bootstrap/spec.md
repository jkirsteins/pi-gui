## ADDED Requirements

### Requirement: The bootstrap thread challenges the solution before it picks a stack

The bootstrap instructions SHALL tell the agent, before its other cards, to separate the need from the solution the user named and to compare that solution with the cheapest different one. When the cheaper one meets the need, they SHALL make the choice the first card. They SHALL tell the agent to judge both only against the need, to skip the card when there is no real alternative, and to accept the user's choice.

#### Scenario: The challenge comes first in the interview

- **WHEN** the bootstrap instructions are built
- **THEN** the heading "1. Interview first" and an empty line are followed by these lines, word for word, as consecutive lines:

```
Set up nothing before the interview ends.

Challenge the solution before you choose a stack. Separate the need from the solution the user named. Platform, technology and look are part of that solution unless the user says why they need them. Compare it with the cheapest different solution that meets the need, on code to write, setup and admin work, and who can use it. When the cheaper one meets the need, make the choice between the two your first card. Judge both only against the need: a missing feature of the named solution is not a reason to reject the other one. When there is no real alternative, skip this card. Once the user picks, gives a reason or repeats the choice, accept it and move on.

Ask with ask_user cards, one decision per card:
- The goal, for example a prototype for fast iteration or a production-ready project. Ask about the stack too when the first message and the choice above do not settle it.
```

- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/bootstrap-instructions.spec.ts -g "the bootstrap instructions challenge the solution before the stack"`
