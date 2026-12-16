## Context

The `ask_user` tool lives in `plugins/lifecycle/extensions/lifecycle.ts`. Its `execute` checks `mayAskUser` and `askError`, shows the card with `ctx.ui.select(questionTitle(question, context), labels, { signal, askUser: true })`, and returns `answerText(...)` from `plugins/lifecycle/src/ask.ts`. A closed card returns `answer === undefined`.

The same extension has an `input` hook and an `agent_start` hook. `agent_start` already counts runs in the closure variable `runs`.

The user's direction: a ticked option is only a shortcut for typing. Every reply to a card goes through one path. The user may get several cards in a row, as long as each one first answers what they said.

## How a reply reaches the agent today (verified in code)

The plugin must treat these existing delivery forms the same. It does not change them; pull request #163 ("One input for question cards") is changing the delivery now.

- **Ticked option, no text:** `ask_user` gets the option as `answer`.
- **Ticked option with text:** `ask_user` gets the option as `answer`. The text follows as a separate steer (`answerQuestionCard` in `apps/desktop/electron/conversation/app-store-composer.ts`).
- **Text on the card, no option:** the text is queued as a literal steer first, then the card is cancelled (`answerQuestionCard`, `tryDeliverCardText` then `close`). pi fires the `input` hook for the steer with `source: "interactive"` and `streamingBehavior: "steer"`, before `ask_user` returns `undefined`.
- **Text in the message box while the card is open:** the same shape. `composerDelivery` in `apps/desktop/contracts/question-dialogs.ts` returns `deliverAs: "steer", closesQuestions: true`, and `queueForRunningTurn` queues the steer before `closePendingQuestions`. The driver calls `session.steer(text)`; pi's `_queueUserInput` fires `input` with `source: "interactive"`, `streamingBehavior: "steer"`.
- **Text typed after the card closed and the run ended:** `session.prompt(..., { source: "interactive" })` fires `input` with `streamingBehavior` undefined, before `agent_start`.
- **Not replies:** `pi.sendUserMessage` from an extension fires `input` with `source: "extension"`. Messages from other threads, worker run notices and epic workflow messages are custom messages sent with `session.sendCustomMessage`; they fire no `input` event. A workflow lead's cards are answered or closed by the workflow thread (`answerText` uses its `"workflow"` form), and the desktop never closes them for a message typed in the lead's thread (`closePendingQuestions` skips workflow leads).

So a user-typed message is an `input` event whose `source` is not `"extension"`. `streamingBehavior` set means it lands in the current run. Undefined means it starts the next run.

## Decisions

### One rule for a reply

A reply to a card is either a returned option, or a user-typed `input` event after the card was shown and before the next card. Both mark the same pending reply. Nothing else depends on which form it was.

All state is in the `lifecycle.ts` closure, next to `runs`:

```ts
let typedInputs = 0;                // user-typed input events seen
let replyAwaited = false;           // a closed card still waits for the user's typed reply
let replyRun: number | undefined;   // the run that received an unanswered reply
```

A reply is pending when `replyRun === runs`.

- `input` hook: when `event.source !== "extension"`, add 1 to `typedInputs`. Then, if `replyAwaited`, set `replyAwaited = false` and `replyRun = event.streamingBehavior ? runs : runs + 1`. Do this before the existing `assignRole` call. The handler still returns `{ action: "continue" }`.
- `ask_user` `execute`, skipped entirely for `workflowLead()`:
  1. After the `mayAskUser` check and before `askError`: if `replyRun === runs` and `answer_to_reply` is not a string with non-blank text, return `text(ANSWER_REPLY_FIRST)` and show no card.
  2. Read `const typedBefore = typedInputs` just before `ctx.ui.select`. Set `replyAwaited = false` and `replyRun = undefined` once the card is shown (a card with the answer answers the pending reply; a card without it means none was pending).
  3. After `select` returns: if `answer !== undefined` or `typedInputs !== typedBefore`, set `replyRun = runs`. Otherwise set `replyAwaited = true`.
- For a workflow lead, none of this state changes and the check never refuses.

### When a pending reply clears

- When a card is shown (step 2 above). If the agent filled `answer_to_reply`, the reply is answered.
- When the run that received the reply ends. This is automatic: the next `agent_start` adds 1 to `runs`, so `replyRun === runs` no longer holds. This keeps "answer in plain text and end your turn" allowed.
- `replyAwaited` (closed card, no text yet) stays set across runs started by other threads, until the user's next typed message or the next card. The state is in memory only; a restart of the runtime clears it.

### The new parameter

Add to the `ask_user` parameters, not required:

```ts
answer_to_reply: {
  type: "string",
  description: "Your answer to what the user said in their reply to your last question. Required after the user replied to a question in this run. It is shown first on the card, before the context.",
}
```

`answer_to_reply` given while no reply is pending is shown the same way. No extra rule.

### Card text

`questionTitle(question, context, answerToReply?)` in `src/ask.ts`. Without a non-blank answer it returns what it returns today. With one it returns:

```
<oneLine(question)>

### Answer to your reply

<answerToReply.trim()>

---

<context.trim()>
```

### Texts

- `ANSWER_REPLY_FIRST`, a new exported constant in `src/ask.ts`: `"The user replied to your last question. Answer what they said before you ask again: put your answer in answer_to_reply, or answer in plain text in your reply and end your turn."`
- A shared sentence `ANSWER_FIRST_RULE`: `"Answer what they said first, in plain text or in answer_to_reply, before you put the next decision to them."`
- `answerText` user forms: the answered form becomes `The user answered "<q>" with: <answer>. ` followed by `ANSWER_FIRST_RULE`. The closed form keeps its four sentences and adds `ANSWER_FIRST_RULE` after "If a reply from them follows as a message, act on that reply." The workflow forms do not change.
- `prompts/ask.md` gains a bullet after the "closed the question" bullet: `"- When the user replies to a question, by an option or by text, answer what they said first: in plain text, ending your turn, or in the answer_to_reply field of your next question, which the card shows first. After a reply, ask_user refuses a question without answer_to_reply. A ticked option needs only a one-line acknowledgement."`

## Spikes

No throwaway spike was needed. Every assumption was checked by reading the code:

- pi `InputEvent` has `source: "interactive" | "rpc" | "extension"` and `streamingBehavior?: "steer" | "followUp"` (`pi-coding-agent/dist/core/extensions/types.d.ts`).
- `steer` and `followUp` run the `input` handlers, with `streamingBehavior` set only while streaming (`agent-session.js` `_queueUserInput`, `_preparePrompt`).
- `sendUserMessage` passes `source: "extension"` (`agent-session.js`).
- The steer is queued before the card is cancelled, for card text and for message box text (`app-store-composer.ts` `answerQuestionCard`, `queueForRunningTurn`).
- Existing tests compare the picked-option text exactly: `test/ask.test.ts` ("a chosen option is reported back in the user's name") and `test/workflow-lead.test.ts`. They are updated to the new text; the "Option picked" scenario text stays true.

## Review bar

The checks prove:

- the guidance text and both user forms of the reply text contain the rule;
- the extension's logic: which event sequences require `answer_to_reply`, which clear it, and how the card text is composed. They are driven through the test harness with `input` events (with `source` and `streamingBehavior`), `agent_start`, `before_agent_start` from a thread message, and `ask_user` calls.

The checks leave out (accepted risks):

- whether a real model follows the rule and writes a good answer;
- the real Electron and pi delivery of steers and card closes. The harness replays the event order read from the code above. No end-to-end run proves it. Pull request #163 may change that order; the harness then needs the new order;
- how the composed card text renders (no renderer change);
- a runtime restart between a closed card and the reply (the state is lost).

## Risks

- If the delivery changes so card text arrives after the card is cancelled and after the run moved on, it is still caught through `replyAwaited`. If it arrives with no `input` event at all, it is not seen as a reply; the prompt rule still applies.
