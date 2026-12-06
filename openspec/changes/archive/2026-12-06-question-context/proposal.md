# Proposal

## Why

An agent's question card shows only the question and a few short option labels. The agent has usually read tasks, files or tool output that the user has not seen, so the user cannot make an informed choice. Example: "Which backlog task should this thread pick up?" with four bare task ids. The `ask` prompt already tells agents to explain in the thread first, but they skip it, and nothing enforces it.

## What Changes

- `ask_user` takes a required `context`: markdown that says what the agent found, what each option means for the user (impact, cost, risk), how the options compare and why one is recommended, and what every task or name it mentions is. It is written in simplified technical English. The tool refuses a question without it.
- A question card shows the question as its heading and the context under it as rendered markdown in a scrolling box, with no length limit.
- An OS notification for a question shows only the question, not the context.
- **BREAKING** for agents only: an `ask_user` call without `context` is refused, and the agent is told to add it.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-questions`: `ask_user` requires a context and the bad-question rules include it; a new requirement says how a question's context is shown in the card and the notification.

## Impact

- `plugins/lifecycle/extensions/lifecycle.ts`, `plugins/lifecycle/src/ask.ts`, `plugins/lifecycle/prompts/ask.md`: the tool's schema, validation and guidance.
- `apps/desktop/contracts/question-dialogs.ts`, `apps/desktop/src/features/extensions/question-card.tsx`, `apps/desktop/electron/platform/notification-manager.ts`, `apps/desktop/src/styles/main.css`: how a question's title is split and drawn.
- No change to the pi runtime, the session driver or the dialog protocol: the context travels in the existing select dialog title.
- Tests: `plugins/lifecycle/test/ask.test.ts`, `apps/desktop/tests/unit/question-dialogs.spec.ts`, `apps/desktop/tests/core/question-cards.spec.ts`, plus a notification check.
