## 1. The refusal names the reply

- [x] 1.1 In `plugins/lifecycle/test/lifecycle-answer-first.test.ts`, change `assertRefusal` and the test "every kind of reply to a card requires an answer before the next card" to expect the text of the scenario "Every reply requires an answer before the next card" for each case. Cases a and b picked "Lazy picker" (b with typed text); cases c to f typed text with no pick. Run it and see it fail.
- [x] 1.2 In `plugins/lifecycle/src/ask.ts`, replace `ANSWER_REPLY_FIRST` with `answerReplyFirst(question, option, typed)` as in design.md Decision 1.
- [x] 1.3 In `plugins/lifecycle/extensions/lifecycle.ts`, add `lastCard`, set it after `ctx.ui.select`, and build the refusal from it, as in design.md Decision 2.
- [x] 1.4 In the test "a reply counts as answered after a card with the answer or at the end of its run", replace the two `assert.notEqual(..., ANSWER_REPLY_FIRST)` checks with checks that the result does not contain "Nothing is missing.".
- [x] 1.5 Run every `Verified by` command of the requirement "An agent answers the user's reply before it asks again", and `node --test plugins/lifecycle/test/lifecycle-answer-first.test.ts plugins/lifecycle/test/ask.test.ts`. Commit with the change folder and push.
