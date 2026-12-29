## Context

The `ask_user` tool in `plugins/lifecycle/extensions/lifecycle.ts` refuses a new card while a reply is not answered: `if (!workflowLead() && replyRun === runs && answerToReply === undefined) return text(ANSWER_REPLY_FIRST);`. The rule arms in two places:

- After `ctx.ui.select` returns: `if (answer !== undefined || typedInputs !== typedBefore) replyRun = runs;`. So a pick, or text typed while the card was open, is a reply.
- In the `input` handler, when `replyAwaited` is set after a dismiss: the next typed message is the reply.

The refusal text is the constant `ANSWER_REPLY_FIRST` in `plugins/lifecycle/src/ask.ts`. It says "The user replied to your last question." It never names the reply. Agents read it as a typed reply that did not reach them.

## Goals / Non-Goals

**Goals:** the refusal names the reply, and says nothing is missing. It keeps the instruction to answer in `answer_to_reply`, or in plain text and end the turn.

**Non-Goals:**

- Any change to the rule: which replies count, when it clears, the workflow-lead exemption. The user rejected both alternatives (a bare pick needs no answer; plain-text output clears the rule).
- The phone, the desktop card code, the phone list truncation and the mirror write loop. Other threads own the last two.
- Quoting the typed text in the refusal. The text is already in the thread as a user message. Pointing to it is enough, and quoting would repeat it.

## Decisions

### 1. A function replaces the constant

In `plugins/lifecycle/src/ask.ts`, remove `ANSWER_REPLY_FIRST` and add:

```ts
export function answerReplyFirst(
  question: string,
  option: string | undefined,
  typed: boolean,
): string {
  const q = oneLine(question);
  const later = "it reaches you when you end your turn.";
  const reply =
    option === undefined
      ? `Your question "${q}" got a reply: the user's message. That message is the whole reply. Nothing is missing. If it is not in the thread yet, ${later}`
      : typed
        ? `On your question "${q}" the user picked "${option}" and also typed a message. The pick and that message are the whole reply. Nothing is missing. If the message is not in the thread yet, ${later}`
        : `On your question "${q}" the user picked "${option}". That pick is the whole reply. Nothing is missing.`;
  return `${reply} Answer it before you ask again: put your answer in answer_to_reply, or answer in plain text in your reply and end your turn.`;
}
```

`option === undefined` means no pick. The rule only arms without a pick when a message was typed, so that case always points to the message.

The typed message may not be in the model's context yet when the refusal fires. A follow-up message (`streamingBehavior: "followUp"`) fires the `input` hook at once, but pi delivers it only when the agent would stop. A steered message sent while parallel tool calls run also waits for the next turn. The extension cannot reliably tell when a queued message is delivered. So the text covers both states with "If the message is not in the thread yet, it reaches you when you end your turn." (Review fix round 1, finding 2.)

### 2. The tool remembers the last card

In `lifecycle.ts`, next to `replyRun`, add `let lastCard: { question: string; option?: string; typedBefore: number } | undefined;`. After `ctx.ui.select` returns, and only when `!workflowLead()`, record the card when the rule arms, in both places where it arms. A helper `armReply(run, card)` sets `lastCard = card` only when `replyRun !== run`, then sets `replyRun = run`. After a pick or card text, the tool calls `armReply(runs, { question, option: answer, typedBefore })`. After a dismiss with no text, it stores the question in `awaitedQuestion` and sets `replyAwaited`. The `input` hook then calls `armReply(...)` with `{ question: awaitedQuestion, typedBefore: typedInputs - 1 }` for the run it already computes (Review fix round 2). Every `replyRun` value stays as before, so the rule refuses exactly when it did. The refusal becomes `answerReplyFirst(lastCard.question, lastCard.option, typedInputs !== lastCard.typedBefore)`.

`typed` is computed when the refusal is built, not when the card closes. So a message the user sends after the pick, in the same run, is named too. This is the case from 12-21: a pick, then a phone message, then a refused card.

A dismiss followed by a typed message has `option` undefined. The refusal points to the message, which is the reply in that case.

Two `ask_user` calls from one assistant message run in parallel, so two cards can be open at once. The `replyRun !== runs` condition keeps the reply that armed the rule named: a second card that settles later in the same run, for example a dismiss, does not replace it (Review fix round 1, finding 1). A message that later arms the rule for a new run names the dismissed card, because the card is recorded when the rule arms (Review fix round 2). If both open cards get a pick, the refusal names only the first pick. The second pick still reaches the agent as its own tool result. This is an accepted limit.

`replyRun` is only set after a card closed, so `lastCard` is always set when the refusal fires. Use a non-null assertion; add no fallback.

### 3. Tests

`assertRefusal` in `plugins/lifecycle/test/lifecycle-answer-first.test.ts` compares with `answerReplyFirst("Which way?", <pick>, <typed>)` for each case and checks the phrases the scenario names. The test "a reply counts as answered after a card with the answer or at the end of its run" compares with `ANSWER_REPLY_FIRST` today. It changes to check that the result does not contain "Nothing is missing." and keeps its card counts. Its scenario does not change.

## Spikes

- A throwaway copy of `plugins/` in `/tmp/refspike` with Decisions 1 and 2 applied. A harness test ran all reply cases and the 12-21 repro (pick, then a steered message, then a new `ask_user`). Results: no card in any case. A pick alone gave "... picked "Lazy picker". That pick is the whole reply. Nothing is missing. ...". Pick with text on the card, and pick followed by a steered message, gave the "also typed a message, which is in the thread" text. Text on the card with no pick, a dismiss with a later message, a dismiss with a steered message, and a dismiss, a thread run and then a message all gave the "the user's message in the thread" text. That was the first wording.
- Review fix round 1, in `/tmp/rf1` and `/tmp/rf2`: at 435f1c5, a probe reproduced all three review findings. Then the whole fix round was applied to a scratch copy. The lifecycle-answer-first, ask and prompts tests passed (92 pass, 0 fail). Undoing each fix alone made its check fail (exit 1).
- Review fix round 2, in `/tmp/rf3`: at 27bac80a, a probe (pick on "First?", dismiss "Second?", end the run, type a message) exited 1, because the refusal named "First?". With `armReply` applied, the probe passed, and all of `plugins/lifecycle/test/*.test.ts` passed (478 pass, 0 fail).

## Risks / Trade-offs

- A message typed after a pick may be about something else, as on 12-21. The refusal still calls it part of the reply. This matches the rule, which already counts it, and it points the agent at a message it can see now or gets when it ends its turn.

## Review bar

The scenario checks prove the refusal text for each kind of reply, that no card shows, and that the existing answer-first rule still holds. They run the extension in the test harness. They do not prove how a real model reads the new text, or anything on the phone or the desktop card. Those are accepted risks.
