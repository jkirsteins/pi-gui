## Why

A task lead put a decision card to the user. The user closed the card and typed a question about costs. The lead measured the costs but never told the user the numbers. It put a new decision card to them instead. This happened twice in one thread. The user wants an answer to what they said before the next card. They still want to get several cards in a row, as long as each one answers them first.

## What Changes

- Every reply to a card counts the same: a ticked option (with or without text), text typed on the card with no option, and text typed in the message box after the card closed. The plugin does not branch on which one it was. Dismissing a card with no text at all is not a reply.
- After the user replied to a card, `ask_user` needs a new parameter, `answer_to_reply`: the agent's answer to what the user said. If it is missing or blank, the tool refuses and tells the agent to answer in that field, or in plain text and end its turn.
- The answer is shown first on the new card, under the heading "Answer to your reply", ahead of the context. The plugin composes this text. The renderer does not change.
- A reply counts as answered once a card with `answer_to_reply` is shown, or when the run that received the reply ends.
- The `ask_user` guidance in `plugins/lifecycle/prompts/ask.md` and the text the agent gets back after a reply (picked option or closed card) say: answer what the user said first, in plain text or in `answer_to_reply`, before you put the next decision to them.
- Messages from other threads, messages an extension sends, and answers from the epic workflow are not user replies.
- Not changing: how pi-gui sends card replies (pull request #163 is changing that input now), how cards look, and every other `ask_user` rule.

## Capabilities

### New Capabilities

### Modified Capabilities

- `user-questions`: adds the rule that an agent answers the user's reply to a card before it asks again, and the `answer_to_reply` parameter that carries that answer.

## Impact

- `plugins/lifecycle/prompts/ask.md`: one new rule.
- `plugins/lifecycle/src/ask.ts`: new sentences in `answerText`, a new refusal text, and `questionTitle` puts the answer first.
- `plugins/lifecycle/extensions/lifecycle.ts`: the `input` hook and the `ask_user` tool track a pending reply; `ask_user` gains `answer_to_reply`.
- `plugins/lifecycle/test/`: new and updated tests; the test harness gains a run start, an input source and a hook during a card.
- No change to the desktop app, the renderer or the card delivery.
