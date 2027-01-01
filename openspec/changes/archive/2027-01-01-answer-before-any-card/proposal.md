# Proposal

## Why

The user typed a question in reply to a card. The agent went on with `set_stage`, which showed the next card, and never answered the question. Today only `ask_user` is held back after a reply, and it lets the agent put the answer on the next card. Every other card shows without an answer.

## What Changes

- New tool `answer_user`. Its text shows in the thread as the agent's normal message, and the agent goes on working.
- After the user types text in reply to a card, pi-gui refuses every next card that the agent's work raises, until the agent has answered. The agent answers with `answer_user`, or with plain text that ends its turn. The rule is in the one place where pi-gui opens cards, so a new card tool gets it without any work.
- A picked option with no text needs no answer. Today it does. **BREAKING** for the current rule.
- `ask_user` loses `answer_to_reply`, and its card loses the "Answer to your reply" part. The plugin's own tracking of replies is removed. **BREAKING**, with no compatibility path.
- `set_stage` and `amend_contract` ask for the rule before their long checks. So the agent hears of a refusal at once and not after minutes.
- A new live check runs the lead's real model through four scenes and fails when a typed reply gets no answer in the thread.

Not in this change:

- Messages the user types when they do not reply to a card.
- A judge in the app for how good an answer is. The app checks only that there is one.
- How cards look and how replies are sent.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-questions`: the rule "An agent answers the user's reply before it asks again" is replaced by a rule for typed replies and all cards.
- `lead-decisions`: the requirement on `ask_reason` no longer names the answer on the card.

## Impact

- Driver: new `packages/pi-sdk-driver/src/reply-owed.ts`; `session-supervisor.ts`, `session-supervisor-utils.ts` and `mcp-attention.ts`.
- Shared types: `packages/session-driver/src/index.ts`, `transcript.ts` and `types.ts`. Question records get two optional marks. Old records still read.
- Desktop: `electron/conversation/app-store-composer.ts` and `electron/workflows/workflow-runtime.ts`.
- Lifecycle plugin: `extensions/lifecycle.ts`, `src/ask.ts`, `src/decisions.ts`, `prompts/ask.md` and their tests.
- New live check `plugins/lifecycle/test/live/answer-reply.live.mjs`.
- No change to the remote protocol or the iPhone app.
