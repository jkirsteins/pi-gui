## MODIFIED Requirements

### Requirement: One rule gives the decision type of every card

A card SHALL have one decision type, whatever thread raised it: a task lead, a subtask lead, a worker or a helper. The type SHALL be the card's own `decisionType` when it names a known type, else `question`. One shared function SHALL give this type to the routing of cards, the drawn cards, the notifications and the decision entries. For a card of a thread under an entry point, the entry point's setting for that type SHALL say who decides a choice or a confirmation: the user on "ask", through a card the entry point's agent writes, and the entry point's agent on "lead". Such a card SHALL go to the entry point's agent on both. The settings of the thread that raised the card SHALL NOT count. A text prompt SHALL always wait for the user. A thread's own card in its own thread SHALL always wait for the user.

#### Scenario: Every card follows the row of its own type, whatever thread raised it

- **WHEN** the shared function is asked for the type of a `select` card with `decisionType` `merge`, a confirm card with `decisionType` `design`, a `select` card with no `decisionType`, a `select` card marked `askUser` with no `decisionType`, a confirm card with no `decisionType`, a text prompt, and a `select` card with the unknown `decisionType` `subthread_card`
- **THEN** the types are `merge`, `design`, `question`, `question`, `question`, `question` and `question`
- **WHEN** an app state has a task lead T in a task worktree; T's reviewer R with an open `select` card rm with `decisionType` `merge`, and an open `select` card rg and an open confirm card rc with no `decisionType`; and a workflow thread W whose lead L of TASK-1.2 has the open cards lm, lg and lc of the same three kinds, and L's implementer I has an open `select` card im with `decisionType` `merge` and an open `select` card ig with no `decisionType`
- **THEN** with every type at its default, each of these eight cards goes to its entry point's agent, and the agent decides none of them
- **AND** after T pins `merge` to "lead", T's agent decides exactly rm; after T pins only `question` to "lead", exactly rg and rc; after R pins `question` to "lead" and T pins nothing, none
- **AND** after W pins `merge` to "lead", W's agent decides exactly lm and im; after W pins only `question` to "lead", exactly lg, lc and ig; after L pins `question` and `merge` to "lead" and W pins nothing, none; and in each case all eight cards still go to their entry point's agent
- **AND** a text prompt of L goes to no agent and no agent decides it, also when W pins `question` to "lead"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/sub-thread-cards.spec.ts -g "the entry point's row of a card's own type says who decides it, whatever thread raised it"`
