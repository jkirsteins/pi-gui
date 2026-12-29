## MODIFIED Requirements

### Requirement: A workflow thread's system prompt has the workflow agent's instructions

pi-gui SHALL add a "workflow agent" section to the system prompt of every run of a thread that runs a workflow, and to no other thread. It SHALL cover scope discipline, the smallest change that solves the subtask's problem, with the subtask's acceptance criteria as a proposal, one small mergeable pull request per subtask, when to ask the user (while the thread's `question` setting is "ask"; on "lead" the agent decides, and asks only with `ask_reason` of `ask_user`, when the answer is the user's own to give, and never in its reply text), that every answer is recorded, and the decision types the thread decides now, which the agent answers with a reason, a cost and an impact. It SHALL say that a card of such a type goes to the agent whether a lead, a worker or a helper raised it, and that a card with no type of its own has the type "Other questions".

#### Scenario: The workflow agent instructions load only in workflow threads

- **WHEN** the workflow runtime extension's `before_agent_start` handler runs once for a thread whose `workflowOf` returns the workflow of TASK-1 and whose `design` setting is "lead", and once for a thread whose `workflowOf` returns null
- **THEN** the first returns a system prompt that keeps the original prompt and adds the heading "You run an epic workflow" with the texts "TASK-1", "backlog task", "smallest change that solves the subtask's problem", "acceptance criteria are a proposal", "small pull request", "ask_user", "answer_subtask_question", "Design and plan approval" and "cost"
- **AND** the second returns no change to the system prompt
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-agent.spec.ts -g "the workflow agent instructions load only in workflow threads"`

#### Scenario: The workflow agent is told that the user decides every type, or which types it decides

- **WHEN** the workflow agent's instructions are built for the workflow of TASK-1, once with every type at "ask" and once with `question` at "lead"
- **THEN** the first contain "The user decides every type. Every card of a lead shows to the user in this thread." and do not contain "except subtask questions"
- **AND** the second contain "to Lead decides for this thread: Other questions.", "A card of such a type, from a lead or from a worker or helper thread under a lead, goes to you as a message" and "A card with no type of its own has the type Other questions.", and do not contain "The user decides every type."
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-agent.spec.ts -g "the workflow agent is told that the user decides every type, or which types it decides"`

#### Scenario: The workflow agent is told to ask the user only while Other questions is Ask me

- **WHEN** the workflow agent's instructions are built for the workflow of TASK-1, once with every type at "ask" and once with `question` at "lead"
- **THEN** the first contain "Ask the user with ask_user instead of answering when" and "pick the narrower one, or ask the user."
- **AND** the second contain neither "Ask the user with ask_user" nor "or ask the user", and contain "Other questions are yours to decide in this thread: ask_user shows no card and takes your own decision.", "pick the narrower option that can be undone", "Ask the user anyway only when the answer is the user's own to give: their taste, such as a look, a name or a wording, or something they said they want to decide or confirm themselves. Then call ask_user with ask_reason, one sentence on why the user must answer: the card shows with your reason on it." and "Never put a question to the user in your reply text"; and the first do not contain "ask_reason"
- **Verified by:** `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-agent.spec.ts -g "the workflow agent is told to ask the user only while Other questions is Ask me"`
