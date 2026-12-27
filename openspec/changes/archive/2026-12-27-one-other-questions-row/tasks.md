# One "Other questions" row - tasks

## 1. One rule for the type of a card

- [x] 1.1 Change the unit tests first: `sub-thread-cards.spec.ts` (pins of `question`, the new test "every card follows the row of its own type, whatever thread raised it", entry types), `workflow-questions.spec.ts` (an untyped choice or confirmation of a subtask lead follows `question`; a text prompt never does), `workflow-cards.spec.ts`, `lead-decision-settings.spec.ts` (ten types, the label, a saved `subthread_card` value is dropped).
- [x] 1.2 `cardDecisionType` in `apps/desktop/contracts/workflow-cards.ts` returns the card's own type, else `question`. One check, `goesToEntryAgent`, serves subtask leads and sub-threads.
- [x] 1.3 Remove `subthread_card` from `apps/desktop/contracts/lead-decisions.ts` and `plugins/lifecycle/src/decisions.ts`. The label of `question` is "Other questions".
- [x] 1.4 `answerQuestion` in `app-store-workflows.ts` takes the entry type from `cardDecisionType`.

## 2. Agent-facing text

- [x] 2.1 The description of `answer_subtask_question` names one rule and no "Sub-thread cards".
- [x] 2.2 The workflow agent's instructions name "Other questions" and cover cards of workers and helpers.
- [x] 2.3 The message for a sub-thread card says "ask the user first" only while the entry point's `question` is "ask". The message for a subtask lead's choice says "asks this with ask_user" only for an `ask_user` card.

## 3. Phone

- [x] 3.1 `phone-decisions.ts` sends the same ten rows to every phone version. The test "no phone gets a sub-thread cards row, and every phone gets the raising thread's label" proves the rows, the refused command, the saved entries and the label.
- [x] 3.2 `crates/pi-remote-protocol`: keep `SubthreadCard`, mark it as no longer sent in a row (enum doc, README, generated types). No version change.

## 4. The real Electron surface

- [x] 4.1 `core/sub-thread-cards.spec.ts`: "Other questions" on "Lead decides" makes the task lead answer a worker's forced git card; the decision entry reads "Other questions".
- [x] 4.2 `core/lead-decisions.spec.ts`: the Settings page has ten rows, the first reads "Other questions", and a lead's own decision entry reads "Other questions".
- [x] 4.3 `core/epic-workflow.spec.ts`: run the tests whose names contain "question".

## 5. Checks

- [x] 5.1 `pnpm check`, the lifecycle plugin tests, `cargo test -p pi-remote-protocol -p pi-remote-core`, `pnpm check:rust`, `openspec validate --all`.

## Not verified

- The iOS simulator tests were not run: another agent uses the simulator. The iOS change is one comment in a UI test.
- No phone build was run against the changed desktop. The unit test of the phone view stands in.
