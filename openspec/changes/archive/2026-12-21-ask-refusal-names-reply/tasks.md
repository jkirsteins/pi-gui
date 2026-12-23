## 1. The refusal names the reply

- [x] 1.1 In `plugins/lifecycle/test/lifecycle-answer-first.test.ts`, change `assertRefusal` and the test "every kind of reply to a card requires an answer before the next card" to expect the text of the scenario "Every reply requires an answer before the next card" for each case. Cases a and b picked "Lazy picker" (b with typed text); cases c to f typed text with no pick. Run it and see it fail.
- [x] 1.2 In `plugins/lifecycle/src/ask.ts`, replace `ANSWER_REPLY_FIRST` with `answerReplyFirst(question, option, typed)` as in design.md Decision 1.
- [x] 1.3 In `plugins/lifecycle/extensions/lifecycle.ts`, add `lastCard`, set it after `ctx.ui.select`, and build the refusal from it, as in design.md Decision 2.
- [x] 1.4 In the test "a reply counts as answered after a card with the answer or at the end of its run", replace the two `assert.notEqual(..., ANSWER_REPLY_FIRST)` checks with checks that the result does not contain "Nothing is missing.".
- [x] 1.5 Run every `Verified by` command of the requirement "An agent answers the user's reply before it asks again", and `node --test plugins/lifecycle/test/lifecycle-answer-first.test.ts plugins/lifecycle/test/ask.test.ts`. Commit with the change folder and push.

## Review fix round 1

- [x] 2.1 Finding 1 (accepted, rule 2: two `ask_user` calls from one assistant message run in parallel, because `executeToolCalls` in `pi-agent-core/dist/agent-loop.js` runs tools in parallel unless one has `executionMode: "sequential"`; a dismiss that settles after a pick overwrites `lastCard`, so the refusal names the dismissed card and points to a message that does not exist; reproduced at 435f1c5 with a scratch harness probe). The rule stays as it is. `ask_user` stays parallel, because making it sequential would change when the rule refuses.
  - Fix: in `plugins/lifecycle/extensions/lifecycle.ts`, in the `ask_user` tool's `execute`, after `ctx.ui.select` returns, inside `if (!workflowLead())`, change `lastCard = { question: question as string, option: answer, typedBefore };` to `if (replyRun !== runs) lastCard = { question: question as string, option: answer, typedBefore };`. Keep it on the line before `if (answer !== undefined || typedInputs !== typedBefore) replyRun = runs;`. A card that settles while a reply already armed the rule in this run no longer replaces the named reply.
  - Test: add `test("the refusal names the pick when a second open card is dismissed", ...)` to `plugins/lifecycle/test/lifecycle-answer-first.test.ts`. Build the harness with `select: () => (n++ === 0 ? "Lazy picker" : undefined)` and `onSelect: () => new Promise<void>((r) => gates.push(r))`, where `n` is a counter and `gates` is an array of resolve functions. Call `h.agentStart()`. Start `const p1 = h.call("ask_user", { ...ASK, question: "First?" })` and `const p2 = h.call("ask_user", { ...ASK, question: "Second?" })` without awaiting. Loop `await new Promise((r) => setImmediate(r))` until `gates.length === 2`. Then `gates[0]!(); await p1; gates[1]!(); await p2;`. Record `const shown = h.selected.length`, call `ask_user` with `ASK`, and assert: `h.selected.length === shown`; the result equals `answerReplyFirst("First?", "Lazy picker", false)`; it matches `/On your question "First\?" the user picked "Lazy picker"/` and `/That pick is the whole reply\./`; it does not match `/Second\?/`. Before the fix the result names "Second?" with "got a reply: the user's message", so the test fails.

- [x] 2.2 Finding 2 (accepted, rule 2: a message sent while the run is active with `streamingBehavior: "followUp"` fires the `input` hook at once, but pi delivers follow-ups only when the agent would stop, in `agent-loop.js` after the inner loop; a steered message sent while parallel tool calls run is also not in the model's context yet; the refusal then says the message "is in the thread", which is false, and can send the agent looking for missing text again; reproduced at 435f1c5: pick, then a `followUp` input, then `ask_user` returned "also typed a message, which is in the thread"). The extension cannot tell reliably when a queued message is delivered, so the text covers both states instead of tracking them. The rule stays as it is.
  - Fix: in `plugins/lifecycle/src/ask.ts`, replace the body of `answerReplyFirst(question, option, typed)` (same signature) with:

    ```ts
    const q = oneLine(question);
    const later = "it reaches you when you end your turn.";
    const reply =
      option === undefined
        ? `Your question "${q}" got a reply: the user's message. That message is the whole reply. Nothing is missing. If it is not in the thread yet, ${later}`
        : typed
          ? `On your question "${q}" the user picked "${option}" and also typed a message. The pick and that message are the whole reply. Nothing is missing. If the message is not in the thread yet, ${later}`
          : `On your question "${q}" the user picked "${option}". That pick is the whole reply. Nothing is missing.`;
    return `${reply} Answer it before you ask again: put your answer in answer_to_reply, or answer in plain text in your reply and end your turn.`;
    ```

  - Test: covered by task 2.3. Its new case uses a `followUp` message and expects "If the message is not in the thread yet, it reaches you when you end your turn.". Before the fix the text lacks that sentence, so the test fails.

- [x] 2.3 Finding 3 (accepted, rule 3: the review bar covers the refusal text for each kind of reply; no case picks and then sends a message after the card closed, so a mutant that snapshots `typed` when the card closes passes the check; the reviewer showed this by running the check on that mutant).
  - Fix: in `plugins/lifecycle/test/lifecycle-answer-first.test.ts`:
    - Add `const FOLLOW_UP = { source: "interactive", streamingBehavior: "followUp" };` next to `STEER`.
    - Add case `"g"` to the case union of `after` and to the loop list in "every kind of reply to a card requires an answer before the next card". In `after`, case g picks "Lazy picker" (add `case_ === "g"` to the pick condition, not to the steer-during-card condition). After `firstCard(h)`, it runs `await h.input("typed", FOLLOW_UP);`.
    - In `assertRefusal`, `picked` is true for a, b and g. The expected text is `answerReplyFirst("Which way?", picked ? "Lazy picker" : undefined, label !== "a" && picked)`. Replace the phrase checks with the phrases of the scenario "Every reply requires an answer before the next card": for c to f, match `/got a reply: the user's message\./` and `/If it is not in the thread yet, it reaches you when you end your turn\./`, and do not match `/picked/`. For b and g, match `/the user picked "Lazy picker"/`, `/also typed a message/` and `/If the message is not in the thread yet, it reaches you when you end your turn\./`. For a, match `/the user picked "Lazy picker"/` and `/That pick is the whole reply\./`. Keep the checks for answer_to_reply, plain text, end your turn, "Which way?", "Nothing is missing." and no "The user replied to your last question".
  - Case g fails on the snapshot mutant, because the pick alone gets "That pick is the whole reply.". It fails at 435f1c5, because the text lacks the sentence from task 2.2.

- [x] 2.4 Run every `Verified by` command of the requirement "An agent answers the user's reply before it asks again" in `openspec/changes/ask-refusal-names-reply/specs/user-questions/spec.md`, including the new scenario "The refusal names the reply that armed it". Also run `node --test plugins/lifecycle/test/lifecycle-answer-first.test.ts plugins/lifecycle/test/ask.test.ts`. Commit the code, the tests and the designer's edits to `openspec/changes/ask-refusal-names-reply/` (spec, design.md, tasks.md) together, and push.

## Review fix round 2

- [x] 3.1 Finding (accepted, rules 1 and 2: two cards are open; the user picks on "First?" and dismisses "Second?"; the run ends; the user types a message, which starts a new run. The `input` hook arms `replyRun` for the new run, but `lastCard` still names the old pick, so the refusal asks the agent to answer an old pick again. Reproduced at 27bac80a: a harness probe exited 1 because the second refusal named "First?"). The fix records the card when the rule arms, in both places where it arms. It does not change when the rule refuses: every `replyRun` value stays the same.
  - Fix in `plugins/lifecycle/extensions/lifecycle.ts`:
    - Next to `let lastCard ...`, add `let awaitedQuestion = "";` and this helper:

      ```ts
      const armReply = (
        run: number,
        card: { question: string; option?: string; typedBefore: number },
      ) => {
        if (replyRun !== run) lastCard = card;
        replyRun = run;
      };
      ```

    - In the `input` handler, inside `if (replyAwaited)`, replace `replyRun = event.streamingBehavior ? runs : runs + 1;` with `armReply(event.streamingBehavior ? runs : runs + 1, { question: awaitedQuestion, typedBefore: typedInputs - 1 });`.
    - In the `ask_user` tool, after `ctx.ui.select` returns, inside `if (!workflowLead())`, replace the three lines (`if (replyRun !== runs) lastCard = ...`, `if (answer !== undefined || typedInputs !== typedBefore) replyRun = runs;`, `else replyAwaited = true;`) with:

      ```ts
      if (answer !== undefined || typedInputs !== typedBefore)
        armReply(runs, { question: question as string, option: answer, typedBefore });
      else {
        awaitedQuestion = question as string;
        replyAwaited = true;
      }
      ```

  - Test: extend `test("the refusal names the pick when a second open card is dismissed", ...)` in `plugins/lifecycle/test/lifecycle-answer-first.test.ts`. Keep its current asserts. After them, run `await h.input("late", { source: "interactive" }); await h.agentStart();`, record `const later = h.selected.length`, call `ask_user` with `ASK`, and assert: `h.selected.length === later`; the result equals `answerReplyFirst("Second?", undefined, true)`; it matches `/Your question "Second\?" got a reply: the user's message\./`; it does not match `/First\?/` and does not match `/picked/`. At 27bac80a the result names "First?" and the pick, so the test fails.
  - Spike: in a scratch copy (`/tmp/rf3`) with this fix applied, the extended case passed. All of `plugins/lifecycle/test/*.test.ts` passed: 478 pass, 0 fail.

- [x] 3.2 Run every `Verified by` command of the requirement "An agent answers the user's reply before it asks again" and `node --test plugins/lifecycle/test/lifecycle-answer-first.test.ts plugins/lifecycle/test/ask.test.ts`. Commit the code, the test and the designer's edits to `openspec/changes/ask-refusal-names-reply/` (spec, proposal.md, design.md, tasks.md) together, and push.
