## Why

An agent must answer the user's reply to an `ask_user` card before it asks again. When it calls `ask_user` too early, the tool refuses with: "The user replied to your last question. Answer what they said before you ask again: ...". Agents read this as a typed reply they never got.

In the epic workflow thread "Implement epic TASK-360" this happened three times (12-17, 12-18 and 12-21). The user picked an option, or their phone message was already in the thread. The agent told the user their phone reply was lost, and no card showed on any device. Nothing was lost.

## What Changes

- The refusal names the reply it is about:
  - After a picked option, it quotes the question and the option, and says the pick is the whole reply and nothing is missing.
  - After a picked option with typed text, or a pick and then a message, it also says the user typed a message. The message may still wait until the run ends, so the refusal says: if it is not in the thread yet, it reaches the agent when it ends its turn.
  - After typed text with no option (on the card, as a message after the card closed, or as a message after a dismiss), it says the reply is the user's message and nothing is missing. It also says the message reaches the agent when it ends its turn if it is not in the thread yet.
  - When two cards are open at once, the refusal names the reply that armed the rule. A second card dismissed later does not replace it. If the user later types a message that starts a new run, the refusal names that message as the reply to the dismissed card.
- The refusal still tells the agent to answer in `answer_to_reply`, or in plain text and end its turn.
- The refusal no longer opens with "The user replied to your last question".

Not changing: the answer-first rule itself (which replies count, when the rule clears, the workflow-lead exemption), the phone, and the desktop card code.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `user-questions`: the refusal before an answered reply names the reply.

## Impact

- `plugins/lifecycle/src/ask.ts`: the constant `ANSWER_REPLY_FIRST` becomes a function that builds the text.
- `plugins/lifecycle/extensions/lifecycle.ts`: the `ask_user` tool remembers the last card's question and pick, and passes them to that function.
- `plugins/lifecycle/test/lifecycle-answer-first.test.ts`: the tests compare against the new text.
