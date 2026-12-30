See `design.md` for the decisions. Change existing tests where one covers the behaviour; add a test only where a task says so.

## 1. The answer says an agent gave it

- [x] 1.1 Add the test "an agent's answer to a choice is marked, live and after a restart" to `packages/pi-sdk-driver/test/restored-questions.test.mts`. See it fail.
- [x] 1.2 Add `byAgent?: true` to the value answer of `HostUiResponse` (`packages/session-driver/src/types.ts`), to the picked outcome (`transcript.ts`) and to `restoredAnswer` (`thread-message.ts`).
- [x] 1.3 In `packages/pi-sdk-driver/src`, keep the mark: `questionOutcome`, `parseQuestionRecordOutcome`, `restoredAnswerOption`, `pendingRestoredAnswers`, `restoredAnswerMessage`, `takeRestoredAnswer`. In `select`, call the dialog option `onAgentAnswer` before the value returns.
- [x] 1.4 In `answerQuestion` (`apps/desktop/electron/workflows/app-store-workflows.ts`), set `byAgent` on a choice's answer when `decision?.decidedBy === "workflow"`.

## 2. The plugin asks before a subtask merges

- [x] 2.1 Change the tests that state the old rule and see them fail:
  - `lifecycle-merge-card.test.ts`: turn "a workflow lead's open pull request joins the merge queue with no card, ..." into "the merge card records an agent's answer, and other text reaches the lead". Extend the fake `select` so that it can call `onAgentAnswer`.
  - `lifecycle-done-approval.test.ts`: turn "a workflow lead's automatic merge approves Done, ..." into "a subtask lead's Done follows from the user's merge choice, not from the workflow lead's". Change "a workflow merge sends one merge notice".
  - `lifecycle-merge-queue.test.ts`: in "leaving the queue clears the approval, tells the lead, and the card comes back", check the exact card sentence of the scenario for the ordinary lead, the lead on "Lead decides" and the subtask lead. Replace the two workflow parts (`flow` and `off`) with the one subtask lead case of the scenario. Delete "a workflow lead's open pull request joins the merge queue before its checks pass".
  - `lifecycle-merge-check.test.ts`: delete "the merge check command merges a ready workflow lead's pull request with no card".
  - `lead-decisions.test.ts`, "only a task lead outside an epic or a workflow thread decides": a subtask lead now gets the merge card.
- [x] 2.2 In `extensions/lifecycle.ts`: remove the `workflowLead()` branch of `settleMonitor`, and the `origin` option and "standing approval" text of `joinMergeQueue`. Add `onAgentAnswer` and the free-text message to `offerMerge`, and `byAgent` to the restored answer in `message_end`.
- [x] 2.3 Add `"agent"` to `mergeApproval.by` and its reader in `src/state.ts`, and correct the comments on `mergeApproval` and `mergeDeclined`. Use `approvedByUser` for Done and the merge notice. Keep a subtask lead from archiving itself.
- [x] 2.4 `src/card-body.ts`: for every lead whose `mergeDeclined` is this pull request, add the sentence "This pull request left the merge queue before it merged: it was removed, or the queue was off. A Merge option puts it in the queue again." It names no decider, because the user or the workflow lead can answer the card. `settleMonitor` passes `declined` with no check on `workflowLead()`. `src/merge-notice.ts`: "by the workflow lead's decision".

## 3. Instructions

- [x] 3.1 Change the tests in `prompts.test.ts`, `workflow-lead.test.ts` and `workflow-agent.spec.ts` named under "Scenario checks", then rename "a workflow lead is told that its task joins the merge queue as soon as the pull request is open" as listed there.
- [x] 3.2 `prompts/workflow-lead.md`: replace the bullet "Merging is an exception to rule 7 ..." with: "Your merge card is one of these cards. pi-gui shows it when the pull request is ready. Only a Merge option on it approves the merge and puts the task in the merge queue. This is an exception to rule 7. The queue merges it only when every required check passed on a commit that holds the latest base. Merge only when the queue says so, with the Merge section's steps. Never merge without that message."
- [x] 3.3 `workflow-agent-prompt.ts`: replace "pi-gui merges a lead's pull request by itself once it is safe, and archives ..." and "You never approve a merge: pi-gui merges." with the two sentences in the scenario "The workflow thread's instructions treat a merge card like any other card".

## 4. Proof

- [x] 4.1 Add the test "a subtask lead's merge card goes through the workflow thread, to the user or the workflow lead" to `apps/desktop/tests/core/epic-workflow.spec.ts`. In `setup`, a `readyPr` option puts TASK-1.2's lead in monitor (a project extension writes its lifecycle `state.json`) and a fake `gh` answers with the open, mergeable PR #21. The scripted model answers the relayed card with `answer_subtask_question` on "Lead decides" and with `put_subtask_question_to_user` on "Ask me".
- [x] 4.2 Run every scenario check, `node plugins/lifecycle/bin/test.mjs`, the whole `epic-workflow.spec.ts` and `merge-card.spec.ts`, and the baseline checks in `docs/ci-baseline.md`.
- [x] 4.3 Search the repository, without `openspec/changes/archive`, for "standing approval" and `origin: "workflow"`. Nothing about merges may be left. Commit and push.

## Scenario checks

### epic-workflow

#### A subtask lead asks the workflow thread before it merges

- A subtask lead's merge card goes through the workflow thread, and the answer comes back: `PI_APP_TEST_LANE=core PI_APP_REAL_AUTH=0 PI_APP_TEST_MODE=background pnpm --dir apps/desktop run test:e2e:runner -- apps/desktop/tests/core/epic-workflow.spec.ts -g "a subtask lead's merge card goes through the workflow thread, to the user or the workflow lead"`
- The workflow thread's instructions treat a merge card like any other card: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-agent.spec.ts -g "the workflow agent is told that it stands between the user and the leads, and which types it decides"`

#### A merge approval says when an agent gave it

- The merge card records an agent's answer, and other text reaches the lead: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-card.test.ts "the merge card records an agent's answer, and other text reaches the lead"`
- An answer counts as the user's only after the user answered or closed a card about it: `pnpm exec playwright test -c apps/desktop/playwright.config.ts apps/desktop/tests/unit/workflow-questions.spec.ts -g "an answer counts as the user's only after the user answered or closed a card about it"`

#### A workflow lead follows the workflow's rules

- A workflow lead gets the workflow rules, and other leads do not: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/workflow-lead.test.ts "a workflow lead gets the workflow rules, and other leads do not"`

### user-questions

#### An agent's answer to a choice is marked, also after a restart

- The mark reaches a live card and a card shown again: `env -u PI_GUI_PROCESS_ROLE -u PI_GUI_RUNTIME_CONFIG -u PI_SESSION_FILE -u PI_SESSION_ID -u PI_GUI_LAG_PROBE sh -c 'pnpm --filter "@pi-gui/pi-sdk-driver..." run build && node plugins/lifecycle/bin/check.mjs packages/pi-sdk-driver/test/restored-questions.test.mts "an agent'"'"'s answer to a choice is marked, live and after a restart"'`

### task-stages

#### A user's Merge choice approves Done for its pull request

- A Merge choice on the merge card approves Done for that pull request: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-done-approval.test.ts "a merge choice on the merge card approves Done only for its pull request"`
- A subtask lead's Done follows from the user's Merge choice, not from the workflow lead's: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-done-approval.test.ts "a subtask lead's Done follows from the user's merge choice, not from the workflow lead's"`

#### The merge check command does what the lead's monitor turn end does

- The command names an idle lead by the pull request's checks: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-check.test.ts "the merge check command names an idle lead by the pull request's checks"`
- The command changes nothing when the task left monitor while gh ran: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-check.test.ts "the merge check command changes nothing when the task left monitor while gh ran"`
- A busy lead ignores the command: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-check.test.ts "a busy lead ignores the merge check command"`

#### The queue's leave command clears the approval and tells the lead

- Leaving the queue clears the approval, tells the lead, and the card comes back: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-merge-queue.test.ts "leaving the queue clears the approval, tells the lead, and the card comes back"`

### desktop-notifications

#### A merge the user did not approve is announced once

- A lead-decided merge puts its merge line in the first Done card: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-done-approval.test.ts "a lead-decided merge puts its merge line in the first Done card"`
- A lead-decided merge with Done on Lead decides sends one merge notice: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lead-decisions.test.ts "a lead-decided merge with Done on Lead decides sends one merge notice"`
- A workflow merge sends one merge notice: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-done-approval.test.ts "a workflow merge sends one merge notice"`
- A merge the user approved is not announced: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/lifecycle-done-approval.test.ts "a merge the user approved is not announced"`

### role-instructions

#### The lead merges only at the head of the merge queue

- The lead's merge steps follow the merge queue: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead merges only at the head of the merge queue"`

#### The babysitter merges the base only for the merge queue's update

- Babysitter branch step: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the babysitter merges the base only for the merge queue's update, with no local checks"`
- The lead has the base merged only on the queue's update message: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "the lead has the base merged only on the merge queue's update message, with no local checks"`
- A workflow lead is told when its task joins the merge queue: `node plugins/lifecycle/bin/check.mjs plugins/lifecycle/test/prompts.test.ts "a workflow lead is told that its task joins the merge queue only after a merge option"`

## Review fix round 1

The reasons are in `design.md`, "Review fix round 1".

- [x] R1.1 Finding 1 (rule 2). In `answerQuestion` (`apps/desktop/electron/workflows/app-store-workflows.ts`), send `byAgent: true` on a choice's answer unless `picked`, or `closedByUser.has(questionId)` and `decision?.decidedBy === "user"`. This replaces the check on `decision?.decidedBy === "workflow"`. `closedByUser.delete` stays after the answer. Test: add "an answer counts as the user's only after the user answered or closed a card about it" to `apps/desktop/tests/unit/workflow-questions.spec.ts`, with the three cards of the scenario, and a fourth that the workflow lead answers with `decided_by: "workflow"` after the user closed its card (it has `byAgent: true`). It fails before the fix, because the first answer has no `byAgent`.
- [x] R1.2 The user's typed yes must reach the card (found while checking finding 2). In the message of `settleUserCard` (same file) and in the bullet "When the user replies in text and picks nothing" of `workflow-agent-prompt.ts`, remove ", in their words". Directly after the sentence that ends with "or put the question again." (in the message: "or put the question to them again with put_subtask_question_to_user.") add: "When their reply means one of the answers the card takes, give that answer exactly as the card writes it. Otherwise give their words." Test: the new test of R1.1 checks the message. "the workflow agent is told that it stands between the user and the leads, and which types it decides" in `workflow-agent.spec.ts` checks the bullet. Both fail before the fix, because the texts say "in their words".
- [x] R1.3 Finding 3 (rule 1, reproduced). In `plugins/lifecycle/src/state.ts` add `mergeDeclinedAt?: string` to `TaskState` and read it in `readState` when it is a string. In `extensions/lifecycle.ts`, the `lifecycle-merge-queue-left` handler writes `mergeDeclinedAt: new Date().toISOString()` with `mergeDeclined`; `joinMergeQueue` and the tool `join_merge_queue` remove both fields; `settleMonitor` passes the time to `cardBody`. In `src/card-body.ts` add the last parameter `leftAt?: string`. With `leftQueue` and `leftAt`, the text after the sentence about the queue is " It left the queue at 2026-12-30 09:18:05 UTC." (the ISO time with a space for "T" and without the milliseconds). With no `leftAt` the sentence stays as it is. Do not change the driver. Test: extend the subtask lead part of "leaving the queue clears the approval, tells the lead, and the card comes back" in `lifecycle-merge-queue.test.ts` with the second leave, with `Date` mocked by `mock.timers` of `node:test`. It fails before the fix, because the third card's text equals the second's.
- [x] R1.4 Run the checks of the three scenarios below, `node plugins/lifecycle/bin/test.mjs`, and the whole `workflow-questions.spec.ts`, `workflow-agent.spec.ts`, `sub-thread-cards.spec.ts` and `epic-workflow.spec.ts`. Commit the edits under `openspec/` with the fixes, and push.
  - New: "An answer counts as the user's only after the user answered or closed a card about it".
  - Extended: "The workflow thread's instructions treat a merge card like any other card" and "Leaving the queue clears the approval, tells the lead, and the card comes back".

Refuted:

- Finding 2: closest to rule 2, but no invariant breaks. A clear typed yes is the user's answer, and `answerQuestion` takes a passed-on answer as the user's only after main saw the user close the card (R1.1). Free text that is no option approves nothing.

## Review fix round 2

The reasons are in `design.md`, "Review fix round 2".

- [x] R2.1 Finding 3 (rule 2). Replace the time of the leave with a count.
  - Test first: in `plugins/lifecycle/test/lifecycle-merge-queue.test.ts`, the subtask lead part of "leaving the queue clears the approval, tells the lead, and the card comes back". Keep `mock.timers.enable`, and delete the `mock.timers.setTime` line, so both leaves have the same clock time. Replace the two "It left the queue at" checks: the second card contains "Times this task left the queue: 1." and the third contains "Times this task left the queue: 2.". Add `assert.notEqual(third, card?.title)`. It fails before the fix, because both cards have the same text.
  - `plugins/lifecycle/src/state.ts`: replace `mergeDeclinedAt?: string` with `mergeLeaves?: number`, with the comment "How often the task left the merge queue. Never reset: each leave gives its card a new text, so an earlier answer does not fit it." `readState` keeps it when it is an integer above 0, like `mergeDeclined`.
  - `plugins/lifecycle/extensions/lifecycle.ts`: the `lifecycle-merge-queue-left` handler writes `mergeLeaves: (latest.mergeLeaves ?? 0) + 1` in place of `mergeDeclinedAt`. `joinMergeQueue` and the tool `join_merge_queue` remove only `mergeDeclined`; they must keep `mergeLeaves`. `settleMonitor` passes `latest?.mergeLeaves` to `cardBody`.
  - `plugins/lifecycle/src/card-body.ts`: replace the parameter `leftAt?: string` with `leaves?: number`. With `leftQueue` and `leaves`, the text after the sentence about the queue is " Times this task left the queue: 2.", with the count. With no `leaves` the sentence stays as it is.
  - Do not change the driver. `mergeDeclinedAt` and "It left the queue at" must not be left in `plugins/`.
- [x] R2.2 Run the check of "Leaving the queue clears the approval, tells the lead, and the card comes back" and `node plugins/lifecycle/bin/test.mjs`. Commit the edits under `openspec/` with the fix, and push.
