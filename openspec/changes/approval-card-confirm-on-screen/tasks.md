## 1. Test first

- [ ] 1.1 In `apps/desktop/tests/core/long-dialogs.spec.ts`, extend `expectInsideWindow`: after the box checks, run `locator.evaluate` with the box, call `document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)`, and expect the result to be the element or a descendant of it (`el === hit || el.contains(hit)`).
- [ ] 1.2 In the same file, replace the test "a very long tab keeps the tabs, buttons and message box on screen" with "a design approval card keeps Confirm, Send, Cancel and the message box on screen". Build the request like `designRequest(outline20())` in `/tmp/task103-spike-shots/zz-task103-spike.spec.ts`: tabs "Proposal" (short markdown), "Specs (20 scenarios)" with an outline of 2 groups, 10 requirements, 2 scenarios each, and "Design" with 300 numbered lines. Before the request, set localStorage key `pi-gui:approval-spec-layout` to `folded`. Steps: open the Specs tab and check the tab strip, "Confirm", the message box, Send and Cancel with `expectInsideWindow`; click "Expand all", check them again, scroll `question-card-body` to the bottom and expect the last scenario title in the viewport; open the Design tab, check them again, scroll the body to the bottom and expect the last line in the viewport; then answer with `answerCard(window, "Confirm", undefined, card)` and expect no pending dialog.
- [ ] 1.3 Prove the test fails without the fix: run the scenario's Verified by command at the current CSS. It must exit non-zero, with the hit test failing on the "Confirm" option. Record the command and the failure line in the commit message.

## 2. Fix

- [ ] 2.1 In `apps/desktop/src/styles/main.css`, after the rule `.question-card > .question-card__body, .question-card > .question-card__options` (about line 3140), add `.question-card[data-question-card="confirm"] > .question-card__options { flex-shrink: 0; }`.
- [ ] 2.2 Run the scenario's Verified by command again. It must pass.
- [ ] 2.3 Run the whole file `apps/desktop/tests/core/long-dialogs.spec.ts` with the same env prefix, and `apps/desktop/tests/core/approval-spec-layout.spec.ts`. Both must pass.
